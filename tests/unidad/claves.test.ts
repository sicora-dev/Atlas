// F16 · Claves MCP: crear (secreto una vez, huella en la base), alcance solo de proyectos visibles, listar y revocar.
import { createHash } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { actorDeClave, type Actor } from '../../src/acceso/acceso.js'
import { crearPglite, desdePglite } from '../../src/bd/conexion.js'
import { aplicarMigraciones } from '../../src/bd/migraciones.js'
import { crearClave, listarClaves, revocarClave } from '../../src/cuentas/claves.js'
import type { Database } from '../../src/dominio/tipos.js'

const T0 = new Date('2026-12-01T09:00:00.000Z')
const T1 = new Date('2026-12-02T09:00:00.000Z')
const web = (user_id: string): Actor => ({ user_id, role: 'member', scope: null, key_permission: null, key_id: null })
const [alba, bea] = [web('alba'), web('bea')]
let db: Database

async function codigo(p: Promise<unknown>): Promise<string> {
  try {
    await p
    return 'SIN ERROR'
  } catch (e) {
    return (e as { code?: string }).code ?? (e as Error).message
  }
}

beforeEach(async () => {
  db = desdePglite(await crearPglite())
  await aplicarMigraciones(db, T0)
  for (const u of ['alba', 'bea']) {
    await db.query("INSERT INTO users (id, email, display_name, password_hash, role, created_at) VALUES ($1, $1 || '@e.es', initcap($1), 'x', 'member', $2)", [u, T0])
  }
  await db.query(
    "INSERT INTO projects (id, name, kind, owner_id, created_at) VALUES ('atlas', 'Atlas', 'project', 'alba', $1), ('boreal', 'Boreal', 'project', 'alba', $1), ('pbea', 'Personal', 'personal', 'bea', $1)",
    [T0],
  )
  await db.query("INSERT INTO project_grants VALUES ('atlas', 'bea', 'read', $1)", [T0])
})
afterEach(async () => {
  await db.close()
})

describe('claves MCP', () => {
  it('el secreto sale una vez, la base guarda su huella y la clave sirve como actor con su alcance', async () => {
    const nueva = await crearClave(db, alba, T0, { name: ' Hermes ', project_ids: ['atlas', 'atlas'], permission: 'read' })
    expect(nueva.secret).toMatch(/^cb_[A-Za-z0-9_-]{43}$/)
    expect(nueva.key).toEqual({ key_id: nueva.key.key_id, name: 'Hermes', project_ids: ['atlas'], permission: 'read', created_at: T0.toISOString(), last_used_at: null, revoked_at: null })
    const filas = JSON.stringify(await db.query('SELECT * FROM mcp_keys'))
    expect(filas.includes(nueva.secret)).toBe(false)
    expect(filas.includes(createHash('sha256').update(nueva.secret).digest('hex'))).toBe(true)
    expect(JSON.stringify(await listarClaves(db, alba)).includes(nueva.secret)).toBe(false)
    const actor = await actorDeClave(db, `Bearer ${nueva.secret}`, T1)
    expect(actor).toEqual({ user_id: 'alba', role: 'member', scope: ['atlas'], key_permission: 'read', key_id: nueva.key.key_id })
    expect((await listarClaves(db, alba))[0]?.last_used_at).toBe(T1.toISOString())
  })

  it('solo admite proyectos que la cuenta ve; uno ajeno o inventado da NOT_FOUND y los datos malos, INVALID', async () => {
    expect(await codigo(crearClave(db, alba, T0, { name: 'x', project_ids: ['pbea'], permission: 'read' }))).toBe('NOT_FOUND')
    expect(await codigo(crearClave(db, alba, T0, { name: 'x', project_ids: ['no-existe'], permission: 'read' }))).toBe('NOT_FOUND')
    expect(await codigo(crearClave(db, bea, T0, { name: 'x', project_ids: ['boreal'], permission: 'write' }))).toBe('NOT_FOUND')
    expect(await codigo(crearClave(db, bea, T0, { name: 'x', project_ids: ['atlas', 'pbea'], permission: 'write' }))).toBe('SIN ERROR')
    expect(await codigo(crearClave(db, alba, T0, { name: '', project_ids: ['atlas'], permission: 'read' }))).toBe('INVALID')
    expect(await codigo(crearClave(db, alba, T0, { name: 'x', project_ids: [], permission: 'read' }))).toBe('INVALID')
    expect(await codigo(crearClave(db, alba, T0, { name: 'x', project_ids: ['atlas'], permission: 'admin' }))).toBe('INVALID')
    expect(await db.query('SELECT 1 FROM mcp_keys WHERE user_id = $1', ['alba'])).toHaveLength(0)
  })

  it('la lista solo enseña los proyectos que la cuenta aún ve, y solo las claves propias', async () => {
    const k = await crearClave(db, bea, T0, { name: 'Claude Code', project_ids: ['atlas', 'pbea'], permission: 'write' })
    await db.query("DELETE FROM project_grants WHERE project_id = 'atlas' AND user_id = 'bea'")
    const lista = await listarClaves(db, bea)
    expect(lista.map((x) => [x.key_id, x.project_ids])).toEqual([[k.key.key_id, ['pbea']]])
    expect(await listarClaves(db, alba)).toEqual([])
  })

  it('revocar vale al momento, solo para la titular, y no cambia la primera fecha', async () => {
    const k = await crearClave(db, alba, T0, { name: 'Hermes', project_ids: ['atlas'], permission: 'write' })
    expect(await codigo(revocarClave(db, bea, T1, k.key.key_id))).toBe('NOT_FOUND')
    expect(await actorDeClave(db, `Bearer ${k.secret}`, T1)).not.toBeNull()
    expect((await revocarClave(db, alba, T1, k.key.key_id)).revoked_at).toBe(T1.toISOString())
    expect(await actorDeClave(db, `Bearer ${k.secret}`, T1)).toBeNull()
    const otraVez = await revocarClave(db, alba, new Date('2026-12-09T09:00:00.000Z'), k.key.key_id)
    expect(otraVez.revoked_at).toBe(T1.toISOString())
  })
})
