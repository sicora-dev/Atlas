// Claves MCP (D6g, D13): personales, con alcance de proyectos y permiso de lectura o escritura. El secreto
// (`cb_` + 43 caracteres) se enseña una sola vez; en la base solo queda su huella sha256. Revocar vale al momento.
import { randomUUID } from 'node:crypto'
import { accesoProyecto, type Actor } from '../acceso/acceso.js'
import { ErrorApi } from '../dominio/errores.js'
import { listarProyectos } from '../dominio/proyectos.js'
import type { Database, McpKey, NewMcpKey, Permission } from '../dominio/tipos.js'
import { huellaSecreto, nuevoSecreto } from './secretos.js'

export const MAX_PROYECTOS_CLAVE = 50

interface FilaClave {
  id: string
  name: string
  permission: Permission
  project_ids: string[]
  created_at: Date
  last_used_at: Date | null
  revoked_at: Date | null
}

/** La web siempre pide como la cuenta (sin alcance): así una clave no crea ni lista otras claves. */
const comoCuenta = (actor: Actor): Actor => ({ ...actor, scope: null, key_permission: null, key_id: null })

function aClave(f: FilaClave, visibles: Set<string>): McpKey {
  return {
    key_id: f.id,
    name: f.name,
    // tipos.ts: solo los proyectos que la cuenta aún puede ver.
    project_ids: f.project_ids.filter((p) => visibles.has(p)),
    permission: f.permission,
    created_at: f.created_at.toISOString(),
    last_used_at: f.last_used_at ? f.last_used_at.toISOString() : null,
    revoked_at: f.revoked_at ? f.revoked_at.toISOString() : null,
  }
}

async function proyectosVisibles(db: Database, actor: Actor): Promise<Set<string>> {
  return new Set((await listarProyectos(db, comoCuenta(actor))).map((p) => p.project_id))
}

export async function listarClaves(db: Database, actor: Actor): Promise<McpKey[]> {
  const filas = await db.query<FilaClave>(
    'SELECT id, name, permission, project_ids, created_at, last_used_at, revoked_at FROM mcp_keys WHERE user_id = $1 ORDER BY created_at DESC, id',
    [actor.user_id],
  )
  const visibles = await proyectosVisibles(db, actor)
  return filas.map((f) => aClave(f, visibles))
}

export async function crearClave(
  db: Database,
  actor: Actor,
  ahora: Date,
  datos: { name: unknown; project_ids: unknown; permission: unknown },
): Promise<NewMcpKey> {
  const nombre = typeof datos.name === 'string' ? datos.name.trim() : ''
  if (nombre.length < 1 || nombre.length > 80) throw new ErrorApi('INVALID')
  if (datos.permission !== 'read' && datos.permission !== 'write') throw new ErrorApi('INVALID')
  if (!Array.isArray(datos.project_ids) || datos.project_ids.some((p) => typeof p !== 'string')) throw new ErrorApi('INVALID')
  const proyectos = [...new Set(datos.project_ids as string[])]
  if (proyectos.length < 1 || proyectos.length > MAX_PROYECTOS_CLAVE) throw new ErrorApi('INVALID')
  // Un proyecto que la cuenta no ve responde igual que uno que no existe (D6c).
  for (const p of proyectos) if ((await accesoProyecto(db, comoCuenta(actor), p)) === null) throw new ErrorApi('NOT_FOUND')
  const secret = nuevoSecreto('cb_')
  const id = randomUUID()
  await db.query(
    'INSERT INTO mcp_keys (id, user_id, name, key_hash, permission, project_ids, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7)',
    [id, actor.user_id, nombre, huellaSecreto(secret), datos.permission, proyectos, ahora],
  )
  const fila: FilaClave = { id, name: nombre, permission: datos.permission, project_ids: proyectos, created_at: ahora, last_used_at: null, revoked_at: null }
  return { key: aClave(fila, new Set(proyectos)), secret }
}

/** Revoca una clave propia. La de otra cuenta, o una que no existe: NOT_FOUND. Revocar dos veces deja la primera fecha. */
export async function revocarClave(db: Database, actor: Actor, ahora: Date, keyId: string): Promise<McpKey> {
  const filas = await db.query<FilaClave>(
    `UPDATE mcp_keys SET revoked_at = coalesce(revoked_at, $3) WHERE id = $1 AND user_id = $2
     RETURNING id, name, permission, project_ids, created_at, last_used_at, revoked_at`,
    [keyId, actor.user_id, ahora],
  )
  const f = filas[0]
  if (!f) throw new ErrorApi('NOT_FOUND')
  return aClave(f, await proyectosVisibles(db, actor))
}
