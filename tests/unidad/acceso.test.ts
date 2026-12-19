// F2 · Módulo de acceso: la matriz de quién ve y quién escribe (D1, D3, D6a, D6f) sobre la base de verdad.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { accesoProyecto, actorDeClave, actorDeSesion, paramsVisibles, permisoDocumento, puedeCrearEn, VISIBLES_SQL, type Actor } from '../../src/acceso/acceso.js'
import { crearPglite, desdePglite } from '../../src/bd/conexion.js'
import { huellaSecreto as huella } from '../../src/cuentas/secretos.js'
import { aplicarMigraciones } from '../../src/bd/migraciones.js'
import type { Database } from '../../src/dominio/tipos.js'

const AHORA = new Date('2026-12-01T09:00:00.000Z')
const CLAVE_BEA = `cb_${'b'.repeat(43)}`
const CLAVE_ALBA_LECTURA = `cb_${'a'.repeat(43)}`
let db: Database

const web = (user_id: string): Actor => ({ user_id, role: 'member', scope: null, key_permission: null, key_id: null })

async function visibles(actor: Actor): Promise<Record<string, boolean>> {
  const filas = await db.query<{ document_id: string; can_write: boolean }>(
    `SELECT v.document_id, v.can_write FROM ${VISIBLES_SQL} v ORDER BY 1`,
    paramsVisibles(actor),
  )
  return Object.fromEntries(filas.map((f) => [f.document_id, f.can_write]))
}

beforeEach(async () => {
  db = desdePglite(await crearPglite())
  await aplicarMigraciones(db, AHORA)
  const q = (sql: string, ...p: unknown[]) => db.query(sql, [...p])
  for (const [id, estado] of [['alba', 'active'], ['bea', 'active'], ['carlos', 'active'], ['dani', 'disabled']]) {
    await q("INSERT INTO users (id, email, display_name, password_hash, role, status, created_at) VALUES ($1, $1 || '@e.es', $1, 'x', 'member', $2, $3)", id, estado, AHORA)
  }
  await q("INSERT INTO projects VALUES ('personal-alba', 'Personal', 'personal', 'alba', $1), ('atlas', 'Atlas', 'project', 'alba', $1), ('boreal', 'Boreal', 'project', 'alba', $1)", AHORA)
  const doc = (id: string, proyecto: string, hereda: boolean, publico: boolean) =>
    q("INSERT INTO documents (id, project_id, type, title, body, author_id, revision_id, inherits_project, is_public, created_at, updated_at) VALUES ($1, $2, 'nota', $1, '', 'alba', 'r', $3, $4, $5, $5)", id, proyecto, hereda, publico, AHORA)
  await doc('guia-atlas', 'atlas', true, false)
  await doc('privada-atlas', 'atlas', false, false)
  await doc('publica-boreal', 'boreal', true, true)
  await doc('nota-personal', 'personal-alba', true, true) // filas raras a propósito: pública y con concesiones
  await q("INSERT INTO project_grants VALUES ('atlas', 'bea', 'read', $1), ('personal-alba', 'bea', 'write', $1)", AHORA)
  await q("INSERT INTO document_grants VALUES ('privada-atlas', 'carlos', 'write', $1), ('nota-personal', 'carlos', 'write', $1)", AHORA)
  await q("INSERT INTO mcp_keys (id, user_id, name, key_hash, permission, project_ids, created_at) VALUES ('k-bea', 'bea', 'x', $1, 'write', ARRAY['boreal'], $3), ('k-alba', 'alba', 'y', $2, 'read', ARRAY['atlas', 'boreal'], $3)", huella(CLAVE_BEA), huella(CLAVE_ALBA_LECTURA), AHORA)
  await q("INSERT INTO web_sessions VALUES ($1, 'bea', $2), ($3, 'dani', $2)", huella('sesion-bea'), AHORA, huella('sesion-dani'))
})
afterEach(async () => {
  await db.close()
})

describe('módulo de acceso', () => {
  it('el titular lee y escribe todo lo suyo', async () => {
    expect(await visibles(web('alba'))).toEqual({ 'guia-atlas': true, 'nota-personal': true, 'privada-atlas': true, 'publica-boreal': true })
  })

  it('la concesión de proyecto solo da lo que hereda, y en lectura', async () => {
    expect(await visibles(web('bea'))).toEqual({ 'guia-atlas': false, 'publica-boreal': false })
  })

  it('la concesión directa da ese documento y nada más del proyecto', async () => {
    expect(await visibles(web('carlos'))).toEqual({ 'privada-atlas': true, 'publica-boreal': false })
    expect(await accesoProyecto(db, web('carlos'), 'atlas')).toBe('documents')
  })

  it('una cuenta inhabilitada no ve nada, ni lo público', async () => {
    expect(await visibles(web('dani'))).toEqual({})
    expect(await actorDeSesion(db, 'sesion-dani')).toBeNull()
  })

  it('el cerebro personal no se comparte aunque haya concesiones o esté marcado público', async () => {
    for (const u of ['bea', 'carlos']) expect(Object.keys(await visibles(web(u)))).not.toContain('nota-personal')
    expect(await accesoProyecto(db, web('bea'), 'personal-alba')).toBeNull()
    expect(await permisoDocumento(db, web('carlos'), 'nota-personal')).toBe('none')
  })

  it('la clave acota proyectos y una clave de lectura nunca escribe', async () => {
    const bea = await actorDeClave(db, `Bearer ${CLAVE_BEA}`, AHORA)
    expect(bea).toMatchObject({ user_id: 'bea', scope: ['boreal'], key_permission: 'write', key_id: 'k-bea' })
    expect(await visibles(bea as Actor)).toEqual({ 'publica-boreal': false })
    expect(await accesoProyecto(db, bea as Actor, 'atlas')).toBeNull()

    const alba = (await actorDeClave(db, `Bearer ${CLAVE_ALBA_LECTURA}`, AHORA)) as Actor
    expect(await permisoDocumento(db, alba, 'guia-atlas')).toBe('read')
    expect(await puedeCrearEn(db, alba, 'atlas')).toBe('read')
    expect(await permisoDocumento(db, alba, 'nota-personal')).toBe('none')
    expect(await permisoDocumento(db, web('alba'), 'guia-atlas')).toBe('write')
  })

  it('sin clave, con clave inventada o revocada no hay actor', async () => {
    expect(await actorDeClave(db, undefined, AHORA)).toBeNull()
    expect(await actorDeClave(db, `Bearer cb_${'z'.repeat(43)}`, AHORA)).toBeNull()
    await db.query("UPDATE mcp_keys SET revoked_at = $1 WHERE id = 'k-bea'", [AHORA])
    expect(await actorDeClave(db, `Bearer ${CLAVE_BEA}`, AHORA)).toBeNull()
    expect((await actorDeSesion(db, 'sesion-bea'))?.user_id).toBe('bea')
    expect(await actorDeSesion(db, 'sesion-inventada')).toBeNull()
  })

  it('acceso a proyecto: titular, concesión, documentos sueltos o nada', async () => {
    expect(await accesoProyecto(db, web('alba'), 'atlas')).toBe('owner')
    expect(await accesoProyecto(db, web('bea'), 'atlas')).toBe('read')
    expect(await accesoProyecto(db, web('carlos'), 'boreal')).toBe('documents')
    expect(await accesoProyecto(db, web('bea'), 'no-existe')).toBeNull()
    expect(await puedeCrearEn(db, web('bea'), 'atlas')).toBe('read')
    expect(await puedeCrearEn(db, web('carlos'), 'atlas')).toBe('read')
    expect(await puedeCrearEn(db, web('alba'), 'atlas')).toBe('write')
  })
})
