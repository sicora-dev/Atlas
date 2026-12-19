// F7 · Documentos: crear, editar con revisión, ajustes del titular, uso y orden por activación, concesiones y enlaces visibles.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Actor } from '../../src/acceso/acceso.js'
import { crearPglite, desdePglite } from '../../src/bd/conexion.js'
import { aplicarMigraciones } from '../../src/bd/migraciones.js'
import {
  actualizarDocumento, cambiarAjuste, crearDocumento, darAccesoDocumento, leerDocumento, listarDocumentosProyecto, quitarAccesoDocumento,
} from '../../src/dominio/documentos.js'
import type { Database } from '../../src/dominio/tipos.js'

const T0 = new Date('2026-12-01T09:00:00.000Z')
const web = (user_id: string): Actor => ({ user_id, role: 'member', scope: null, key_permission: null, key_id: null })
const [alba, bea, carlos] = [web('alba'), web('bea'), web('carlos')]
let db: Database

async function codigo(p: Promise<unknown>): Promise<string> {
  try {
    await p
    return 'SIN ERROR'
  } catch (e) {
    return (e as { code?: string }).code ?? (e as Error).message
  }
}
const nuevo = (actor: Actor, project_id: string, title: string, type: 'nota' | 'guia' = 'nota') => crearDocumento(db, actor, T0, { project_id, type, title, body: `Texto de ${title}.` })
const titulos = async (actor: Actor) => (await listarDocumentosProyecto(db, actor, T0, 'atlas')).map((d) => d.title)

beforeEach(async () => {
  db = desdePglite(await crearPglite())
  await aplicarMigraciones(db, T0)
  for (const u of ['alba', 'bea', 'carlos']) {
    await db.query("INSERT INTO users (id, email, display_name, password_hash, role, created_at) VALUES ($1, $1 || '@e.es', $1, 'x', 'member', $2)", [u, T0])
    await db.query("INSERT INTO projects (id, name, kind, owner_id, created_at) VALUES ('personal-' || $1, 'Personal', 'personal', $1, $2)", [u, T0])
  }
  await db.query("INSERT INTO projects (id, name, kind, owner_id, created_at) VALUES ('atlas', 'Atlas', 'project', 'alba', $1)", [T0])
  await db.query("INSERT INTO project_grants VALUES ('atlas', 'bea', 'write', $1)", [T0])
})
afterEach(async () => {
  await db.close()
})

describe('documentos', () => {
  it('I3: desde la web se quita lo marcado <private> (también sin cerrar), pero no se tocan claves ni espacios', async () => {
    const CB = `cb_${'W'.repeat(43)}`
    const d = await crearDocumento(db, alba, T0, { project_id: 'atlas', type: 'nota', title: 'Mi <private>x</private>nota', body: `a  b ${CB} <private>PRIV`, tags: ['ops'] })
    expect([d.title, d.body]).toEqual(['Mi nota', `a  b ${CB} `])
    const e = await actualizarDocumento(db, alba, T0, d.document_id, d.revision_id, { body: 'nuevo <private>y</private>' })
    expect(e.body).toBe('nuevo ')
    expect(await codigo(crearDocumento(db, alba, T0, { project_id: 'atlas', type: 'nota', title: '<private>todo</private>', body: '' }))).toBe('INVALID')
  })

  it('crea con permiso de escritura, hereda el proyecto y normaliza etiquetas', async () => {
    const d = await crearDocumento(db, bea, T0, { project_id: 'atlas', type: 'guia', title: 'Guía', body: '', tags: [' Contratación ', 'contratacion'] })
    expect(d).toMatchObject({ type: 'guia', inherits_project: true, is_public: false, tags: ['contratacion'], can_write: true, is_owner: false, author_id: 'bea' })
    expect(await codigo(nuevo(carlos, 'atlas', 'x'))).toBe('NOT_FOUND')
    await db.query("UPDATE project_grants SET permission = 'read'")
    expect(await codigo(nuevo(bea, 'atlas', 'x'))).toBe('FORBIDDEN')
    expect(await codigo(crearDocumento(db, alba, T0, { project_id: 'atlas', type: 'receta' as 'nota', title: 'x', body: '' }))).toBe('INVALID')
    const lectura: Actor = { ...alba, scope: ['atlas'], key_permission: 'read', key_id: 'k' }
    expect(await codigo(nuevo(lectura, 'atlas', 'x'))).toBe('FORBIDDEN')
  })

  it('edita sobre la revisión vigente y la segunda edición recibe CONFLICT', async () => {
    const d = await nuevo(alba, 'atlas', 'Guía')
    const r1 = await actualizarDocumento(db, bea, T0, d.document_id, d.revision_id, { body: 'De Bea.' })
    expect(r1.revision_id).not.toBe(d.revision_id)
    expect(await codigo(actualizarDocumento(db, alba, T0, d.document_id, d.revision_id, { body: 'De Alba.' }))).toBe('CONFLICT')
    expect((await leerDocumento(db, alba, T0, d.document_id, false)).body).toBe('De Bea.')
    expect(await codigo(actualizarDocumento(db, carlos, T0, d.document_id, r1.revision_id, { body: 'x' }))).toBe('NOT_FOUND')
    expect(await codigo(actualizarDocumento(db, { ...bea, key_permission: 'read' }, T0, 'no-existe', 'r', { body: 'x' }))).toBe('FORBIDDEN')
  })

  it('solo el titular fija, publica y cambia la herencia; un personal no se publica', async () => {
    const d = await nuevo(alba, 'atlas', 'Guía')
    expect(await codigo(cambiarAjuste(db, bea, T0, d.document_id, 'is_public', true))).toBe('FORBIDDEN')
    expect((await cambiarAjuste(db, alba, T0, d.document_id, 'is_public', true)).is_public).toBe(true)
    await cambiarAjuste(db, alba, T0, d.document_id, 'is_public', false)
    await cambiarAjuste(db, alba, T0, d.document_id, 'inherits_project', false)
    expect(await codigo(leerDocumento(db, bea, T0, d.document_id, false))).toBe('NOT_FOUND')
    const p = await nuevo(alba, 'personal-alba', 'Mía')
    expect(await codigo(cambiarAjuste(db, alba, T0, p.document_id, 'is_public', true))).toBe('FORBIDDEN')
    expect((await cambiarAjuste(db, alba, T0, p.document_id, 'pinned', true)).pinned).toBe(true)
  })

  it('abrir un documento cuenta como uso de esa persona y solo cambia su orden; lo fijado va primero', async () => {
    const a = await nuevo(alba, 'atlas', 'A')
    const b = await nuevo(alba, 'atlas', 'B')
    const inicial = await titulos(alba)
    expect(inicial).toEqual(await titulos(bea))
    const segundo = inicial[1] === 'A' ? a : b
    await leerDocumento(db, alba, T0, segundo.document_id, true)
    expect((await titulos(alba))[0]).toBe(segundo.title)
    expect(await titulos(bea)).toEqual(inicial)
    const primero = segundo === a ? b : a
    await cambiarAjuste(db, alba, T0, primero.document_id, 'pinned', true)
    expect((await titulos(alba))[0]).toBe(primero.title)
  })

  it('salir en la lista del proyecto no cuenta como uso: mirar la lista no cambia el orden de nadie (D8)', async () => {
    await nuevo(alba, 'atlas', 'A')
    await nuevo(alba, 'atlas', 'B')
    const usos = async () => Number((await db.query<{ n: string }>('SELECT count(*) AS n FROM document_uses'))[0]?.n)
    await titulos(bea)
    await titulos(alba)
    expect(await usos()).toBe(0)
  })

  it('compartir un documento suelto da ese y nada más; en un personal no se comparte', async () => {
    const g = await nuevo(alba, 'atlas', 'Guía')
    const n = await nuevo(alba, 'atlas', 'Nota')
    expect((await darAccesoDocumento(db, alba, T0, g.document_id, 'carlos@e.es', 'read')).map((x) => [x.user_id, x.via])).toEqual([['carlos', 'directo']])
    expect((await leerDocumento(db, carlos, T0, g.document_id, false)).can_write).toBe(false)
    expect(await codigo(leerDocumento(db, carlos, T0, n.document_id, false))).toBe('NOT_FOUND')
    expect((await listarDocumentosProyecto(db, carlos, T0, 'atlas')).map((d) => d.title)).toEqual(['Guía'])
    await quitarAccesoDocumento(db, alba, T0, g.document_id, 'carlos')
    expect(await codigo(leerDocumento(db, carlos, T0, g.document_id, false))).toBe('NOT_FOUND')
    const p = await nuevo(alba, 'personal-alba', 'Mía')
    expect(await codigo(darAccesoDocumento(db, alba, T0, p.document_id, 'bea@e.es', 'read'))).toBe('FORBIDDEN')
  })

  it('un enlace solo sale si se leen los dos extremos', async () => {
    const g = await nuevo(alba, 'atlas', 'Guía')
    const p = await nuevo(alba, 'personal-alba', 'Privada')
    await db.query("INSERT INTO document_links VALUES ($1, $2, 'depende_de', 'alba', $3)", [g.document_id, p.document_id, T0])
    expect((await leerDocumento(db, alba, T0, g.document_id, false)).links.map((l) => [l.direction, l.other.title])).toEqual([['out', 'Privada']])
    expect((await leerDocumento(db, bea, T0, g.document_id, false)).links).toEqual([])
  })
})
