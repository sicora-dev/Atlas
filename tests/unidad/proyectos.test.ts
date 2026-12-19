// F6 · Proyectos: qué proyectos ve cada cuenta, con qué acceso, cuántos documentos suyos, y quién gestiona.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Actor } from '../../src/acceso/acceso.js'
import { crearPglite, desdePglite } from '../../src/bd/conexion.js'
import { aplicarMigraciones } from '../../src/bd/migraciones.js'
import {
  accesosProyecto, crearProyecto, darAccesoProyecto, listarProyectos, normalizarRepositorio, obtenerProyecto, quitarAccesoProyecto,
  vincularRepositorio,
} from '../../src/dominio/proyectos.js'
import type { Database } from '../../src/dominio/tipos.js'

const T0 = new Date('2026-12-01T09:00:00.000Z')
const web = (user_id: string): Actor => ({ user_id, role: 'member', scope: null, key_permission: null, key_id: null })
const [alba, bea, carlos] = [web('alba'), web('bea'), web('carlos')]
let db: Database
let atlas: string

async function codigo(p: Promise<unknown>): Promise<string> {
  try {
    await p
    return 'SIN ERROR'
  } catch (e) {
    return (e as { code?: string }).code ?? (e as Error).message
  }
}
const resumen = async (a: Actor) => (await listarProyectos(db, a)).map((p) => [p.name, p.my_access, p.visible_count])

beforeEach(async () => {
  db = desdePglite(await crearPglite())
  await aplicarMigraciones(db, T0)
  for (const u of ['alba', 'bea', 'carlos']) {
    await db.query("INSERT INTO users (id, email, display_name, password_hash, role, created_at) VALUES ($1, $1 || '@e.es', $1, 'x', 'member', $2)", [u, T0])
    await db.query("INSERT INTO projects (id, name, kind, owner_id, created_at) VALUES ('personal-' || $1, 'Personal', 'personal', $1, $2)", [u, T0])
  }
  atlas = (await crearProyecto(db, alba, T0, ' Atlas ')).project_id
  const doc = (id: string, hereda: boolean) =>
    db.query("INSERT INTO documents (id, project_id, type, title, body, author_id, revision_id, inherits_project, created_at, updated_at) VALUES ($1, $2, 'nota', $1, '', 'alba', 'r', $3, $4, $4)", [id, atlas, hereda, T0])
  await doc('a1', true)
  await doc('a2', true)
  await doc('a3', false)
  await db.query("INSERT INTO documents (id, project_id, type, title, body, author_id, revision_id, created_at, updated_at) VALUES ('p1', 'personal-alba', 'nota', 'p1', '', 'alba', 'r', $1, $1)", [T0])
})
afterEach(async () => {
  await db.close()
})

describe('proyectos', () => {
  it('cada cuenta ve sus proyectos con su acceso y solo cuenta lo que puede leer', async () => {
    expect(await resumen(alba)).toEqual([['Personal', 'owner', 1], ['Atlas', 'owner', 3]])
    expect(await resumen(bea)).toEqual([['Personal', 'owner', 0]])
    await darAccesoProyecto(db, alba, T0, atlas, 'BEA@e.es', 'read')
    await db.query("INSERT INTO document_grants VALUES ('a3', 'carlos', 'read', $1)", [T0])
    await db.query("INSERT INTO project_grants VALUES ('personal-alba', 'bea', 'write', $1)", [T0]) // fila rara: un personal no se comparte
    expect(await resumen(bea)).toEqual([['Personal', 'owner', 0], ['Atlas', 'read', 2]])
    expect(await resumen(carlos)).toEqual([['Personal', 'owner', 0], ['Atlas', 'documents', 1]])
  })

  it('un proyecto oculto responde igual que uno que no existe', async () => {
    expect(await codigo(obtenerProyecto(db, bea, atlas))).toBe('NOT_FOUND')
    expect(await codigo(obtenerProyecto(db, bea, 'no-existe'))).toBe('NOT_FOUND')
    expect(await codigo(obtenerProyecto(db, bea, 'personal-alba'))).toBe('NOT_FOUND')
    expect(await codigo(crearProyecto(db, bea, T0, '   '))).toBe('INVALID')
  })

  it('solo el titular da y quita acceso, y nunca en un personal', async () => {
    expect((await darAccesoProyecto(db, alba, T0, atlas, 'bea@e.es', 'write')).map((g) => [g.user_id, g.permission, g.via])).toEqual([['bea', 'write', 'proyecto']])
    expect((await darAccesoProyecto(db, alba, T0, atlas, 'bea@e.es', 'read')).map((g) => g.permission)).toEqual(['read'])
    expect(await codigo(accesosProyecto(db, bea, atlas))).toBe('FORBIDDEN')
    expect(await codigo(darAccesoProyecto(db, bea, T0, atlas, 'carlos@e.es', 'read'))).toBe('FORBIDDEN')
    expect(await codigo(darAccesoProyecto(db, carlos, T0, atlas, 'bea@e.es', 'read'))).toBe('NOT_FOUND')
    expect(await codigo(darAccesoProyecto(db, alba, T0, 'personal-alba', 'bea@e.es', 'read'))).toBe('FORBIDDEN')
    expect(await codigo(darAccesoProyecto(db, alba, T0, atlas, 'nadie@e.es', 'read'))).toBe('INVALID')
    expect(await quitarAccesoProyecto(db, alba, atlas, 'bea')).toEqual([])
    expect(await codigo(obtenerProyecto(db, bea, atlas))).toBe('NOT_FOUND')
  })

  it('los repositorios se normalizan y solo los ve el titular', async () => {
    expect(normalizarRepositorio('git@github.com:Alba/Atlas.git')).toBe('github.com/alba/atlas')
    expect(normalizarRepositorio('https://user@github.com/alba/atlas/')).toBe('github.com/alba/atlas')
    expect(normalizarRepositorio('ssh://git@gitlab.ejemplo.es:2222/eq/atlas.git')).toBe('gitlab.ejemplo.es/eq/atlas')
    expect(normalizarRepositorio('https://github.com/Alba/Atlas.git/')).toBe('github.com/alba/atlas')
    expect(await codigo(Promise.resolve().then(() => normalizarRepositorio('nada')))).toBe('INVALID')
    expect((await vincularRepositorio(db, alba, T0, atlas, 'git@github.com:alba/atlas.git')).repositories).toEqual(['github.com/alba/atlas'])
    await darAccesoProyecto(db, alba, T0, atlas, 'bea@e.es', 'write')
    expect((await obtenerProyecto(db, bea, atlas)).repositories).toEqual([])
    expect(await codigo(vincularRepositorio(db, bea, T0, atlas, 'github.com/x/y'))).toBe('FORBIDDEN')
  })
})
