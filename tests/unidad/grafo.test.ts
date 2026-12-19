// F11 · Grafo: todo lo visible con aislados, enlaces con los dos extremos en la escena, filtros y too_big.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Actor } from '../../src/acceso/acceso.js'
import { crearPglite, desdePglite } from '../../src/bd/conexion.js'
import { aplicarMigraciones } from '../../src/bd/migraciones.js'
import { cambiarAjuste, crearDocumento } from '../../src/dominio/documentos.js'
import { crearEnlace } from '../../src/dominio/enlaces.js'
import { escenaGrafo } from '../../src/dominio/grafo.js'
import type { Database, DocType, GraphScene } from '../../src/dominio/tipos.js'

const T0 = new Date('2026-12-01T09:00:00.000Z')
const web = (user_id: string): Actor => ({ user_id, role: 'member', scope: null, key_permission: null, key_id: null })
const [alba, bea] = [web('alba'), web('bea')]
let db: Database
let a: string
let b: string
let c: string
let d: string

const doc = async (project_id: string, title: string, type: DocType) => (await crearDocumento(db, alba, T0, { project_id, type, title, body: '' })).document_id
const nodos = (e: GraphScene) => e.nodes.map((n) => n.title).sort()
const grados = (e: GraphScene) => Object.fromEntries(e.nodes.map((n) => [n.title, n.degree]))
const aristas = (e: GraphScene) => e.edges.map((x) => `${x.type}:${x.cross_project ? 'cruza' : 'dentro'}`).sort()

beforeEach(async () => {
  db = desdePglite(await crearPglite())
  await aplicarMigraciones(db, T0)
  for (const u of ['alba', 'bea']) {
    await db.query("INSERT INTO users (id, email, display_name, password_hash, role, created_at) VALUES ($1, $1 || '@e.es', $1, 'x', 'member', $2)", [u, T0])
  }
  await db.query("INSERT INTO projects (id, name, kind, owner_id, created_at) VALUES ('atlas', 'Atlas', 'project', 'alba', $1), ('boreal', 'Boreal', 'project', 'alba', $1)", [T0])
  await db.query("INSERT INTO project_grants VALUES ('atlas', 'bea', 'read', $1)", [T0])
  a = await doc('atlas', 'A', 'guia')
  b = await doc('atlas', 'B', 'hecho')
  c = await doc('atlas', 'C', 'nota')
  d = await doc('boreal', 'D', 'concepto')
  await crearEnlace(db, alba, T0, a, b, 'relaciona')
  await crearEnlace(db, alba, T0, a, d, 'parte_de')
})
afterEach(async () => {
  await db.close()
})

describe('grafo', () => {
  it('enseña todo lo visible, aislados incluidos, con el grado contado en la escena', async () => {
    const deAlba = await escenaGrafo(db, alba, {})
    expect([nodos(deAlba), aristas(deAlba), deAlba.too_big]).toEqual([['A', 'B', 'C', 'D'], ['parte_de:cruza', 'relaciona:dentro'], false])
    expect(grados(deAlba)).toEqual({ A: 2, B: 1, C: 0, D: 1 })
    const deBea = await escenaGrafo(db, bea, {})
    expect([nodos(deBea), aristas(deBea)]).toEqual([['A', 'B', 'C'], ['relaciona:dentro']])
    expect(grados(deBea)).toEqual({ A: 1, B: 1, C: 0 })
  })

  it('un enlace sale solo si sus dos extremos están en la escena; lo privado de Alba no cambia nada para Bea', async () => {
    const antes = await escenaGrafo(db, bea, {})
    const p = await doc('atlas', 'Privada', 'nota')
    await cambiarAjuste(db, alba, T0, p, 'inherits_project', false)
    await crearEnlace(db, alba, T0, a, p, 'relaciona')
    expect(await escenaGrafo(db, bea, {})).toEqual(antes)
    expect(nodos(await escenaGrafo(db, alba, { project_ids: ['boreal'] }))).toEqual(['D'])
    expect((await escenaGrafo(db, alba, { project_ids: ['boreal'] })).edges).toEqual([])
  })

  it('filtra nodos por tipo y enlaces por tipo y por «solo entre proyectos» sin quitar nodos', async () => {
    expect(nodos(await escenaGrafo(db, alba, { types: ['guia', 'concepto'] }))).toEqual(['A', 'D'])
    const cruces = await escenaGrafo(db, alba, { cross_only: true })
    expect([nodos(cruces), aristas(cruces)]).toEqual([['A', 'B', 'C', 'D'], ['parte_de:cruza']])
    expect(aristas(await escenaGrafo(db, alba, { link_types: ['relaciona'] }))).toEqual(['relaciona:dentro'])
  })

  it('por encima de 500 nodos o de 2000 enlaces devuelve too_big y la escena vacía', async () => {
    await db.query(
      `INSERT INTO documents (id, project_id, type, title, body, tags, author_id, revision_id, inherits_project, created_at, updated_at)
       SELECT 'n' || g, 'boreal', 'nota', 'N' || g, '', '{}', 'alba', 'r' || g, true, $1, $1 FROM generate_series(1, 46) g`,
      [T0],
    )
    await db.query(
      `INSERT INTO document_links (from_document_id, to_document_id, type, created_by, created_at)
       SELECT x.id, y.id, 'relaciona', 'alba', $1 FROM documents x, documents y WHERE x.id LIKE 'n%' AND y.id LIKE 'n%' AND x.id <> y.id`,
      [T0],
    )
    expect(await escenaGrafo(db, alba, { project_ids: ['boreal'] })).toEqual({ nodes: [], edges: [], too_big: true })
    expect((await escenaGrafo(db, bea, {})).too_big).toBe(false)
    await db.query(
      `INSERT INTO documents (id, project_id, type, title, body, tags, author_id, revision_id, inherits_project, created_at, updated_at)
       SELECT 'm' || g, 'atlas', 'nota', 'M' || g, '', '{}', 'alba', 's' || g, true, $1, $1 FROM generate_series(1, 497) g`,
      [T0],
    )
    expect((await escenaGrafo(db, bea, {})).too_big).toBe(false)
    await doc('atlas', 'La 501', 'nota')
    expect(await escenaGrafo(db, bea, {})).toEqual({ nodes: [], edges: [], too_big: true })
  })
})
