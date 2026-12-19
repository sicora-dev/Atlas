// F4 · Cuentas: alta por invitación de un solo uso que caduca a las 72 h, sesiones y administración (D2, D6).
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { crearPglite, desdePglite } from '../../src/bd/conexion.js'
import { aplicarMigraciones } from '../../src/bd/migraciones.js'
import {
  aceptarInvitacion, cambiarContrasena, cancelarInvitacion, consultarInvitacion, crearAdministrador, enlaceCambioContrasena, enlaceDe,
  entrar, inhabilitar, invitar, listarInvitaciones, salir, VIGENCIA_ENLACE_MS,
} from '../../src/cuentas/cuentas.js'
import { huellaSecreto } from '../../src/cuentas/secretos.js'
import type { Database } from '../../src/dominio/tipos.js'

const T0 = new Date('2026-12-01T09:00:00.000Z')
const mas = (ms: number) => new Date(T0.getTime() + ms)
let db: Database
let adminId: string

beforeEach(async () => {
  db = desdePglite(await crearPglite())
  await aplicarMigraciones(db, T0)
  adminId = (await crearAdministrador(db, T0, { email: ' Alba@Ejemplo.es', display_name: 'Alba', password: 'alba-clave-1' })).user_id
})
afterEach(async () => {
  await db.close()
})

async function codigo(p: Promise<unknown>): Promise<string> {
  try {
    await p
    return 'SIN ERROR'
  } catch (e) {
    return (e as { code?: string; message: string }).code ?? (e as Error).message
  }
}

/** Apunta las sentencias que se lanzan dentro de cada transacción, en orden. */
function vigilada(base: Database): { db: Database; dentro: string[] } {
  const dentro: string[] = []
  return {
    dentro,
    db: {
      query: (sql, params) => base.query(sql, params),
      exec: (sql) => base.exec(sql),
      close: () => base.close(),
      transaction: (fn) =>
        base.transaction((tx) =>
          fn({
            query: (sql, params) => {
              dentro.push(sql)
              return tx.query(sql, params)
            },
          }),
        ),
    },
  }
}

describe('cuentas', () => {
  it('el primer administrador se crea con el bloqueo de administración tomado: dos consolas a la vez no dan dos', async () => {
    const otra = desdePglite(await crearPglite())
    try {
      await aplicarMigraciones(otra, T0)
      const v = vigilada(otra)
      await crearAdministrador(v.db, T0, { email: 'carla@ejemplo.es', display_name: 'Carla', password: 'carla-clave-1' })
      expect(v.dentro[0]).toMatch(/^SELECT pg_advisory_xact_lock\(\d+\)$/)
      expect(v.dentro[1]).toBe("SELECT 1 FROM users WHERE role = 'admin'")
    } finally {
      await otra.close()
    }
  })

  it('la consola crea una sola administración, con su cerebro personal', async () => {
    expect(await codigo(crearAdministrador(db, T0, { email: 'otra@ejemplo.es', display_name: 'Otra', password: 'otra-clave-1' }))).toBe('Ya hay una cuenta de administración')
    const p = await db.query<{ kind: string; owner_id: string }>('SELECT kind, owner_id FROM projects')
    expect(p).toEqual([{ kind: 'personal', owner_id: adminId }])
    expect((await entrar(db, T0, 'alba@ejemplo.es', 'alba-clave-1'))?.user.role).toBe('admin')
  })

  it('una invitación sirve una sola vez y crea la cuenta con su cerebro personal', async () => {
    const { invitation, secreto } = await invitar(db, T0, adminId, 'bea@ejemplo.es')
    expect(invitation.expires_at).toBe(mas(VIGENCIA_ENLACE_MS).toISOString())
    expect(enlaceDe('https://c.es', 'invitacion', secreto)).toBe(`https://c.es/entrar#invitacion=${secreto}`)
    expect(await consultarInvitacion(db, T0, secreto)).toEqual({ email: 'bea@ejemplo.es', expires_at: invitation.expires_at })
    const bea = await aceptarInvitacion(db, T0, secreto, 'Bea', 'bea-clave-22')
    expect(bea).toMatchObject({ email: 'bea@ejemplo.es', role: 'member', status: 'active' })
    expect((await db.query("SELECT 1 FROM projects WHERE owner_id = $1 AND kind = 'personal'", [bea.user_id])).length).toBe(1)
    expect(await codigo(aceptarInvitacion(db, T0, secreto, 'Bea dos', 'bea-clave-33'))).toBe('INVALID_LINK')
    expect(await codigo(invitar(db, T0, adminId, 'BEA@ejemplo.es'))).toBe('CONFLICT')
    expect(await codigo(aceptarInvitacion(db, T0, 'inventado', 'X', 'clave-larga-1'))).toBe('INVALID_LINK')
  })

  it('una invitación caduca a las 72 horas exactas', async () => {
    const a = await invitar(db, T0, adminId, 'a@ejemplo.es')
    const b = await invitar(db, T0, adminId, 'b@ejemplo.es')
    await aceptarInvitacion(db, mas(VIGENCIA_ENLACE_MS - 1000), a.secreto, 'A', 'clave-larga-a')
    expect(await codigo(aceptarInvitacion(db, mas(VIGENCIA_ENLACE_MS), b.secreto, 'B', 'clave-larga-b'))).toBe('INVALID_LINK')
    const estados = (await listarInvitaciones(db, mas(VIGENCIA_ENLACE_MS))).map((i) => [i.email, i.status]).sort()
    expect(estados).toEqual([['a@ejemplo.es', 'usada'], ['b@ejemplo.es', 'caducada']])
    const c = await invitar(db, T0, adminId, 'c@ejemplo.es')
    expect((await cancelarInvitacion(db, T0, c.invitation.invitation_id)).status).toBe('cancelada')
    expect(await codigo(aceptarInvitacion(db, T0, c.secreto, 'C', 'clave-larga-c'))).toBe('INVALID_LINK')
  })

  it('entrar da una sesión guardada como huella; salir la borra', async () => {
    expect(await entrar(db, T0, 'alba@ejemplo.es', 'mala-clave-1')).toBeNull()
    expect(await entrar(db, T0, 'nadie@ejemplo.es', 'alba-clave-1')).toBeNull()
    const s = await entrar(db, T0, 'ALBA@ejemplo.es ', 'alba-clave-1')
    if (!s) throw new Error('sin sesión')
    expect(await db.query('SELECT user_id FROM web_sessions WHERE token_hash = $1', [huellaSecreto(s.token)])).toEqual([{ user_id: adminId }])
    await salir(db, s.token)
    expect(await db.query('SELECT 1 FROM web_sessions')).toEqual([])
  })

  it('el enlace de cambio de contraseña sirve una vez y cierra todas las sesiones', async () => {
    await entrar(db, T0, 'alba@ejemplo.es', 'alba-clave-1')
    await entrar(db, T0, 'alba@ejemplo.es', 'alba-clave-1')
    const { secreto } = await enlaceCambioContrasena(db, T0, adminId, null)
    await cambiarContrasena(db, T0, secreto, 'alba-clave-nueva')
    expect(await db.query('SELECT 1 FROM web_sessions')).toEqual([])
    expect(await entrar(db, T0, 'alba@ejemplo.es', 'alba-clave-1')).toBeNull()
    expect(await entrar(db, T0, 'alba@ejemplo.es', 'alba-clave-nueva')).not.toBeNull()
    expect(await codigo(cambiarContrasena(db, T0, secreto, 'otra-clave-mas'))).toBe('INVALID_LINK')
    expect(await codigo(cambiarContrasena(db, T0, secreto, 'corta'))).toBe('INVALID')
  })

  it('la última administración activa no se puede inhabilitar (INVALID, en llano); con otra activa, sí', async () => {
    let error: unknown
    await inhabilitar(db, T0, adminId, true).catch((e: unknown) => (error = e))
    expect(error).toMatchObject({ code: 'INVALID', message: 'No se puede inhabilitar: es la última cuenta de administración activa.' })
    expect((await entrar(db, T0, 'alba@ejemplo.es', 'alba-clave-1'))?.user.status).toBe('active')
    const { secreto } = await invitar(db, T0, adminId, 'bea@ejemplo.es')
    const bea = await aceptarInvitacion(db, T0, secreto, 'Bea', 'bea-clave-12')
    // En la V1 no hay cambio de rol: la segunda administración se pone a mano para la prueba.
    await db.query("UPDATE users SET role = 'admin' WHERE id = $1", [bea.user_id])
    expect((await inhabilitar(db, T0, adminId, true)).status).toBe('disabled')
    expect(await codigo(inhabilitar(db, T0, bea.user_id, true))).toBe('INVALID')
    expect((await inhabilitar(db, T0, adminId, false)).status).toBe('active')
    const v = vigilada(db)
    await inhabilitar(v.db, T0, adminId, false)
    expect(v.dentro[0]).toMatch(/^SELECT pg_advisory_xact_lock\(\d+\)$/)
  })

  it('inhabilitar cierra sesiones, revoca claves e impide entrar', async () => {
    const { secreto } = await invitar(db, T0, adminId, 'bea@ejemplo.es')
    const bea = await aceptarInvitacion(db, T0, secreto, 'Bea', 'bea-clave-22')
    await entrar(db, T0, 'bea@ejemplo.es', 'bea-clave-22')
    await db.query("INSERT INTO mcp_keys (id, user_id, name, key_hash, permission, project_ids, created_at) VALUES ('k', $1, 'x', 'h', 'write', '{}', $2)", [bea.user_id, T0])
    expect((await inhabilitar(db, mas(1000), bea.user_id, true)).status).toBe('disabled')
    expect(await db.query('SELECT 1 FROM web_sessions WHERE user_id = $1', [bea.user_id])).toEqual([])
    expect(await db.query("SELECT revoked_at FROM mcp_keys WHERE id = 'k'")).toEqual([{ revoked_at: mas(1000) }])
    expect(await entrar(db, T0, 'bea@ejemplo.es', 'bea-clave-22')).toBeNull()
    expect(await codigo(inhabilitar(db, T0, 'no-existe', true))).toBe('NOT_FOUND')
  })
})
