// F12 · Bandeja de consolidación: proponer desde episodios, quién la ve, confirmar con cambios y descartar.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Actor } from '../../src/acceso/acceso.js'
import { crearPglite, desdePglite } from '../../src/bd/conexion.js'
import { aplicarMigraciones } from '../../src/bd/migraciones.js'
import { cambiarAjuste, crearDocumento } from '../../src/dominio/documentos.js'
import { bandeja, confirmarPropuesta, descartarPropuesta, proponer } from '../../src/dominio/propuestas.js'
import type { Database, DocType } from '../../src/dominio/tipos.js'

const T0 = new Date('2026-12-01T09:00:00.000Z')
const web = (user_id: string): Actor => ({ user_id, role: 'member', scope: null, key_permission: null, key_id: null })
const [alba, bea, carlos] = [web('alba'), web('bea'), web('carlos')]
let db: Database
let e1: string
let e2: string

async function codigo(p: Promise<unknown>): Promise<string> {
  try {
    await p
    return 'SIN ERROR'
  } catch (e) {
    return (e as { code?: string }).code ?? (e as Error).message
  }
}
const doc = async (actor: Actor, project_id: string, title: string, type: DocType = 'episodio') =>
  (await crearDocumento(db, actor, T0, { project_id, type, title, body: `Texto de ${title}.` })).document_id
const propuesta = (actor: Actor, fuentes: string[], extra: object = {}) =>
  proponer(db, actor, T0, { project_id: 'atlas', source_document_ids: fuentes, type: 'hecho', title: 'La caché rompe los despliegues', body: 'Vaciarla antes.', ...extra })
const contar = async (tabla: string) => Number((await db.query<{ n: string }>(`SELECT count(*) AS n FROM ${tabla}`))[0]?.n)

beforeEach(async () => {
  db = desdePglite(await crearPglite())
  await aplicarMigraciones(db, T0)
  for (const u of ['alba', 'bea', 'carlos']) {
    await db.query("INSERT INTO users (id, email, display_name, password_hash, role, created_at) VALUES ($1, $1 || '@e.es', initcap($1), 'x', 'member', $2)", [u, T0])
  }
  await db.query("INSERT INTO projects (id, name, kind, owner_id, created_at) VALUES ('atlas', 'Atlas', 'project', 'alba', $1), ('boreal', 'Boreal', 'project', 'alba', $1)", [T0])
  await db.query("INSERT INTO project_grants VALUES ('atlas', 'bea', 'write', $1), ('atlas', 'carlos', 'read', $1)", [T0])
  e1 = await doc(bea, 'atlas', 'Martes: falló el despliegue')
  e2 = await doc(bea, 'atlas', 'Jueves: otra vez la caché')
})
afterEach(async () => {
  await db.close()
})

describe('propuestas', () => {
  it('proponer pide de 1 a 10 episodios legibles del mismo proyecto y poder escribir en él', async () => {
    const guia = await doc(bea, 'atlas', 'Cómo desplegar', 'guia')
    const deBoreal = await doc(alba, 'boreal', 'Episodio de Boreal')
    expect(await codigo(propuesta(bea, [e1, guia]))).toBe('INVALID')
    expect(await codigo(propuesta(bea, [e1, deBoreal]))).toBe('INVALID')
    expect(await codigo(propuesta(bea, []))).toBe('INVALID')
    expect(await codigo(propuesta(bea, Array.from({ length: 11 }, (_, i) => `x${i}`)))).toBe('INVALID')
    expect(await codigo(propuesta(bea, [e1], { type: 'episodio' }))).toBe('INVALID')
    expect(await codigo(propuesta(carlos, [e1]))).toBe('FORBIDDEN')
    expect(await codigo(propuesta({ ...bea, key_permission: 'read' }, [e1]))).toBe('FORBIDDEN')
    expect(await codigo(proponer(db, bea, T0, { project_id: 'boreal', source_document_ids: [deBoreal], type: 'hecho', title: 'x', body: '' }))).toBe('NOT_FOUND')
    expect(await propuesta(bea, [e1, e2, e1])).toEqual({ proposal_id: expect.any(String) })
  })

  it('la bandeja la ve quien escribe en el proyecto y lee todas las fuentes', async () => {
    const oculto = await doc(alba, 'atlas', 'Episodio solo de Alba')
    await cambiarAjuste(db, alba, T0, oculto, 'inherits_project', false)
    await propuesta(bea, [e1, e2])
    await proponer(db, alba, new Date(T0.getTime() + 1000), { project_id: 'atlas', source_document_ids: [e1, oculto], type: 'hecho', title: 'Con una fuente oculta', body: 'Vaciarla antes.' })
    expect((await bandeja(db, alba)).map((p) => p.title)).toEqual(['La caché rompe los despliegues', 'Con una fuente oculta'])
    const deBea = await bandeja(db, bea)
    expect(deBea.map((p) => [p.title, p.proposed_by, p.project_name, p.sources.map((s) => s.title).sort()])).toEqual([
      ['La caché rompe los despliegues', 'Bea', 'Atlas', ['Jueves: otra vez la caché', 'Martes: falló el despliegue']],
    ])
    expect(await bandeja(db, carlos)).toEqual([])
  })

  it('confirmar crea el documento con los cambios, hereda el proyecto y enlaza se_basa_en a cada fuente', async () => {
    const { proposal_id } = await propuesta(bea, [e1, e2])
    const d = await confirmarPropuesta(db, alba, T0, proposal_id, { title: 'La caché de Atlas rompe los despliegues' })
    expect(d).toMatchObject({ type: 'hecho', title: 'La caché de Atlas rompe los despliegues', body: 'Vaciarla antes.', inherits_project: true, author_id: 'alba' })
    expect(d.sources.map((s) => s.document_id).sort()).toEqual([e1, e2].sort())
    expect(d.links.filter((l) => l.type === 'se_basa_en' && l.direction === 'out')).toHaveLength(2)
    expect(await bandeja(db, alba)).toEqual([])
    expect(await codigo(confirmarPropuesta(db, bea, T0, proposal_id, {}))).toBe('NOT_FOUND')
    expect(await contar("documents WHERE type = 'hecho'")).toBe(1)
  })

  it('descartar no crea nada y la saca de la bandeja de todos', async () => {
    const { proposal_id } = await propuesta(bea, [e2], { type: 'decision', title: 'Prohibir la caché' })
    expect(await codigo(descartarPropuesta(db, carlos, T0, proposal_id))).toBe('NOT_FOUND')
    const antes = await contar('documents')
    await descartarPropuesta(db, bea, T0, proposal_id)
    expect(await contar('documents')).toBe(antes)
    expect([await bandeja(db, alba), await bandeja(db, bea)]).toEqual([[], []])
    expect(await codigo(confirmarPropuesta(db, alba, T0, proposal_id, {}))).toBe('NOT_FOUND')
  })
  it('B4 (m2): confirmar desde la web con cambios quita lo marcado <private> del título, del texto y de las etiquetas', async () => {
    const { proposal_id } = await propuesta(bea, [e1, e2])
    const d = await confirmarPropuesta(db, alba, T0, proposal_id, { title: 'La caché <private>PRIV-TITULO</private>', body: 'Vaciarla antes. <private>PRIV-WEB', tags: ['ops <private>PRIV-TAG</private>'] })
    expect([d.title, d.body, d.tags]).toEqual(['La caché ', 'Vaciarla antes. ', ['ops']])
    expect(JSON.stringify(await db.query('SELECT title, body, tags FROM documents'))).not.toMatch(/PRIV-/)
  })
})
