// Cuentas (D2, D3, D6): alta por invitación, enlaces de un solo uso (invitación y cambio de contraseña),
// sesiones web y administración de cuentas. Todo con la hora del reloj inyectable.
import { randomUUID } from 'node:crypto'
import { codigoPg, ErrorApi } from '../dominio/errores.js'
import type { AccountRow, Database, Invitation, User } from '../dominio/tipos.js'
import { cifrarContrasena, comprobarContrasena, huellaSecreto, nuevoSecreto } from './secretos.js'

export const VIGENCIA_ENLACE_MS = 72 * 3600 * 1000 // D2: caduca a las 72 h

type Consulta = Pick<Database, 'query'>
interface FilaUsuario {
  id: string
  email: string
  display_name: string
  role: 'admin' | 'member'
  status: 'active' | 'disabled'
  created_at: Date
}

const aUsuario = (f: FilaUsuario): User => ({ user_id: f.id, email: f.email, display_name: f.display_name, role: f.role, status: f.status })

export function normalizarCorreo(email: unknown): string {
  const e = typeof email === 'string' ? email.trim().toLowerCase() : ''
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) || e.length > 200) throw new ErrorApi('INVALID')
  return e
}
function validarNombre(nombre: unknown): string {
  const n = typeof nombre === 'string' ? nombre.trim() : ''
  if (n.length < 1 || n.length > 80) throw new ErrorApi('INVALID')
  return n
}
function validarContrasena(c: unknown): string {
  // NIST SP 800-63B: al menos 8 caracteres.
  if (typeof c !== 'string' || c.length < 8 || c.length > 200) throw new ErrorApi('INVALID')
  return c
}

async function insertarCuenta(tx: Consulta, ahora: Date, email: string, nombre: string, hash: string, role: 'admin' | 'member'): Promise<User> {
  const id = randomUUID()
  try {
    await tx.query('INSERT INTO users (id, email, display_name, password_hash, role, created_at) VALUES ($1, $2, $3, $4, $5, $6)', [id, email, nombre, hash, role, ahora])
  } catch (e) {
    if (codigoPg(e) === '23505') throw new ErrorApi('CONFLICT')
    throw e
  }
  await tx.query("INSERT INTO projects (id, name, kind, owner_id, created_at) VALUES ($1, 'Personal', 'personal', $2, $3)", [randomUUID(), id, ahora])
  return { user_id: id, email, display_name: nombre, role, status: 'active' }
}

/** Número fijo del bloqueo que ordena, una tras otra, las transacciones que cambian quién administra. Con él, dos
 *  consolas a la vez no crean dos administradores en PostgreSQL (READ COMMITTED) (revisión F1-F14, I3). En PGlite las
 *  transacciones ya van en fila y la función existe igual, así que la misma sentencia vale para los dos. */
export const BLOQUEO_ADMINISTRACION = 7_316_001
export const SQL_BLOQUEO_ADMINISTRACION = `SELECT pg_advisory_xact_lock(${BLOQUEO_ADMINISTRACION})`

/** Consola (D2): la primera cuenta de administración. Se niega si ya hay alguna. */
export async function crearAdministrador(db: Database, ahora: Date, datos: { email: string; display_name: string; password: string }): Promise<User> {
  const email = normalizarCorreo(datos.email)
  const nombre = validarNombre(datos.display_name)
  const hash = await cifrarContrasena(validarContrasena(datos.password))
  return db.transaction(async (tx) => {
    await tx.query(SQL_BLOQUEO_ADMINISTRACION)
    const hay = await tx.query("SELECT 1 FROM users WHERE role = 'admin'")
    if (hay.length > 0) throw new Error('Ya hay una cuenta de administración')
    return insertarCuenta(tx, ahora, email, nombre, hash, 'admin')
  })
}

async function nuevoEnlace(db: Consulta, ahora: Date, kind: 'invitacion' | 'cambio_contrasena', email: string, userId: string | null, creadoPor: string | null) {
  const secreto = nuevoSecreto()
  const id = randomUUID()
  const caduca = new Date(ahora.getTime() + VIGENCIA_ENLACE_MS)
  await db.query(
    'INSERT INTO one_time_links (id, kind, token_hash, email, user_id, created_by, created_at, expires_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
    [id, kind, huellaSecreto(secreto), email, userId, creadoPor, ahora, caduca],
  )
  return { id, secreto, caduca }
}

/** Enlace que se entrega: el secreto va tras «#», así no viaja en la ruta ni queda en registros. */
export function enlaceDe(origen: string, kind: 'invitacion' | 'cambio_contrasena', secreto: string): string {
  return `${origen}/entrar#${kind === 'invitacion' ? 'invitacion' : 'cambio'}=${secreto}`
}

export async function invitar(db: Database, ahora: Date, adminId: string, email: unknown): Promise<{ invitation: Invitation; secreto: string }> {
  const correo = normalizarCorreo(email)
  if ((await db.query('SELECT 1 FROM users WHERE email = $1', [correo])).length > 0) throw new ErrorApi('CONFLICT')
  const e = await nuevoEnlace(db, ahora, 'invitacion', correo, null, adminId)
  return { invitation: { invitation_id: e.id, email: correo, created_at: ahora.toISOString(), expires_at: e.caduca.toISOString(), status: 'pendiente' }, secreto: e.secreto }
}

async function enlaceVigente(db: Consulta, ahora: Date, kind: string, secreto: unknown, bloquear: boolean) {
  if (typeof secreto !== 'string' || secreto.length > 100) throw new ErrorApi('INVALID_LINK')
  const filas = await db.query<{ id: string; email: string; user_id: string | null; expires_at: Date }>(
    `SELECT id, email, user_id, expires_at FROM one_time_links
     WHERE token_hash = $1 AND kind = $2 AND used_at IS NULL AND cancelled_at IS NULL AND expires_at > $3${bloquear ? ' FOR UPDATE' : ''}`,
    [huellaSecreto(secreto), kind, ahora],
  )
  const f = filas[0]
  if (!f) throw new ErrorApi('INVALID_LINK')
  return f
}

export async function consultarInvitacion(db: Database, ahora: Date, secreto: unknown): Promise<{ email: string; expires_at: string }> {
  const f = await enlaceVigente(db, ahora, 'invitacion', secreto, false)
  return { email: f.email, expires_at: f.expires_at.toISOString() }
}

/** Alta con invitación: gasta el enlace, crea la cuenta y su cerebro personal en una sola transacción. */
export async function aceptarInvitacion(db: Database, ahora: Date, secreto: unknown, nombre: unknown, password: unknown): Promise<User> {
  const n = validarNombre(nombre)
  const hash = await cifrarContrasena(validarContrasena(password))
  return db.transaction(async (tx) => {
    const f = await enlaceVigente(tx, ahora, 'invitacion', secreto, true)
    await tx.query('UPDATE one_time_links SET used_at = $2 WHERE id = $1', [f.id, ahora])
    return insertarCuenta(tx, ahora, f.email, n, hash, 'member')
  })
}

export async function enlaceCambioContrasena(db: Database, ahora: Date, userId: string, creadoPor: string | null): Promise<{ secreto: string; caduca: Date }> {
  const filas = await db.query<{ email: string }>('SELECT email FROM users WHERE id = $1', [userId])
  const u = filas[0]
  if (!u) throw new ErrorApi('NOT_FOUND')
  return nuevoEnlace(db, ahora, 'cambio_contrasena', u.email, userId, creadoPor)
}

/** Cambia la contraseña con un enlace de un uso y cierra todas las sesiones web de esa cuenta. */
export async function cambiarContrasena(db: Database, ahora: Date, secreto: unknown, password: unknown): Promise<void> {
  const hash = await cifrarContrasena(validarContrasena(password))
  await db.transaction(async (tx) => {
    const f = await enlaceVigente(tx, ahora, 'cambio_contrasena', secreto, true)
    await tx.query('UPDATE one_time_links SET used_at = $2 WHERE id = $1', [f.id, ahora])
    await tx.query('UPDATE users SET password_hash = $2 WHERE id = $1', [f.user_id, hash])
    await tx.query('DELETE FROM web_sessions WHERE user_id = $1', [f.user_id])
  })
}

/** Entrar: devuelve el usuario y el secreto de la cookie, o null (mismo resultado para correo o contraseña malos). */
export async function entrar(db: Database, ahora: Date, email: unknown, password: unknown): Promise<{ user: User; token: string } | null> {
  if (typeof email !== 'string' || typeof password !== 'string') return null
  const filas = await db.query<FilaUsuario & { password_hash: string }>("SELECT * FROM users WHERE email = $1 AND status = 'active'", [email.trim().toLowerCase()])
  const f = filas[0]
  if (!f || !(await comprobarContrasena(password, f.password_hash))) return null
  const token = nuevoSecreto()
  await db.query('INSERT INTO web_sessions (token_hash, user_id, created_at) VALUES ($1, $2, $3)', [huellaSecreto(token), f.id, ahora])
  return { user: aUsuario(f), token }
}

export async function salir(db: Database, token: string | undefined): Promise<void> {
  if (token) await db.query('DELETE FROM web_sessions WHERE token_hash = $1', [huellaSecreto(token)])
}

export async function usuario(db: Database, userId: string): Promise<User | null> {
  const f = (await db.query<FilaUsuario>('SELECT * FROM users WHERE id = $1', [userId]))[0]
  return f ? aUsuario(f) : null
}

export async function listarCuentas(db: Database): Promise<AccountRow[]> {
  const filas = await db.query<FilaUsuario>('SELECT * FROM users ORDER BY created_at, id')
  return filas.map((f) => ({ ...aUsuario(f), created_at: f.created_at.toISOString() }))
}

function estadoInvitacion(f: { used_at: Date | null; cancelled_at: Date | null; expires_at: Date }, ahora: Date): Invitation['status'] {
  if (f.used_at) return 'usada'
  if (f.cancelled_at) return 'cancelada'
  return f.expires_at <= ahora ? 'caducada' : 'pendiente'
}

export async function listarInvitaciones(db: Database, ahora: Date): Promise<Invitation[]> {
  const filas = await db.query<{ id: string; email: string; created_at: Date; expires_at: Date; used_at: Date | null; cancelled_at: Date | null }>(
    "SELECT id, email, created_at, expires_at, used_at, cancelled_at FROM one_time_links WHERE kind = 'invitacion' ORDER BY created_at DESC, id",
  )
  return filas.map((f) => ({ invitation_id: f.id, email: f.email, created_at: f.created_at.toISOString(), expires_at: f.expires_at.toISOString(), status: estadoInvitacion(f, ahora) }))
}

export async function cancelarInvitacion(db: Database, ahora: Date, id: string): Promise<Invitation> {
  await db.query("UPDATE one_time_links SET cancelled_at = $2 WHERE id = $1 AND kind = 'invitacion' AND used_at IS NULL AND cancelled_at IS NULL", [id, ahora])
  const inv = (await listarInvitaciones(db, ahora)).find((i) => i.invitation_id === id)
  if (!inv) throw new ErrorApi('NOT_FOUND')
  return inv
}

export const TEXTO_ULTIMA_ADMINISTRACION = 'No se puede inhabilitar: es la última cuenta de administración activa.'

/** Inhabilitar cierra sus sesiones y revoca sus claves MCP al momento (D6a). La última cuenta de administración activa
 *  no se puede inhabilitar: se quedaría la instalación sin nadie que administre (revisión F1-F14, m2). Va con el
 *  bloqueo de administración para que dos administraciones no se inhabiliten la una a la otra a la vez. */
export async function inhabilitar(db: Database, ahora: Date, userId: string, inhabilitada: boolean): Promise<AccountRow> {
  await db.transaction(async (tx) => {
    await tx.query(SQL_BLOQUEO_ADMINISTRACION)
    if (inhabilitada) {
      const admin = await tx.query("SELECT 1 FROM users WHERE id = $1 AND role = 'admin' AND status = 'active'", [userId])
      const otras = await tx.query("SELECT 1 FROM users WHERE id <> $1 AND role = 'admin' AND status = 'active'", [userId])
      if (admin.length > 0 && otras.length === 0) throw new ErrorApi('INVALID', TEXTO_ULTIMA_ADMINISTRACION)
    }
    const filas = await tx.query('UPDATE users SET status = $2 WHERE id = $1 RETURNING id', [userId, inhabilitada ? 'disabled' : 'active'])
    if (filas.length === 0) throw new ErrorApi('NOT_FOUND')
    if (inhabilitada) {
      await tx.query('DELETE FROM web_sessions WHERE user_id = $1', [userId])
      await tx.query('UPDATE mcp_keys SET revoked_at = $2 WHERE user_id = $1 AND revoked_at IS NULL', [userId, ahora])
    }
  })
  const fila = (await listarCuentas(db)).find((c) => c.user_id === userId)
  if (!fila) throw new ErrorApi('NOT_FOUND')
  return fila
}
