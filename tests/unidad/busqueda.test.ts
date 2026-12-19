// F9 · Búsqueda: palabras sin acentos y activación fusionadas con RRF, filtrando lo visible antes de limitar.
// B4: con texto, lo fijado solo pasa delante si responde (revisión B3, I1; suelo medido en docs/plan/medidas/busqueda.md).
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Actor } from '../../src/acceso/acceso.js'
import { crearPglite, desdePglite } from '../../src/bd/conexion.js'
import { aplicarMigraciones } from '../../src/bd/migraciones.js'
import { buscar, fusionar } from '../../src/dominio/busqueda.js'
import { cambiarAjuste, crearDocumento, leerDocumento } from '../../src/dominio/documentos.js'
import { indexarPendientes, listaSignificado, SUELO_BGE_M3 } from '../../src/dominio/significado.js'
import type { Database, DocType, Embedder } from '../../src/dominio/tipos.js'

const T0 = new Date('2026-12-01T09:00:00.000Z')
const web = (user_id: string): Actor => ({ user_id, role: 'member', scope: null, key_permission: null, key_id: null })
const [alba, bea] = [web('alba'), web('bea')]
let db: Database

const doc = async (project_id: string, title: string, body: string, type: DocType = 'nota') =>
  (await crearDocumento(db, alba, T0, { project_id, type, title, body })).document_id
const ids = async (actor: Actor, q: string, extra: object = {}) => (await buscar(db, actor, T0, { q, ...extra })).results.map((r) => r.document.document_id)

beforeEach(async () => {
  db = desdePglite(await crearPglite())
  await aplicarMigraciones(db, T0)
  for (const u of ['alba', 'bea']) {
    await db.query("INSERT INTO users (id, email, display_name, password_hash, role, created_at) VALUES ($1, $1 || '@e.es', $1, 'x', 'member', $2)", [u, T0])
  }
  await db.query("INSERT INTO projects (id, name, kind, owner_id, created_at) VALUES ('atlas', 'Atlas', 'project', 'alba', $1), ('boreal', 'Boreal', 'project', 'alba', $1)", [T0])
  await db.query("INSERT INTO project_grants VALUES ('atlas', 'bea', 'read', $1)", [T0])
})
afterEach(async () => {
  await db.close()
})

describe('búsqueda', () => {
  it('RRF suma 1/(60 + rango) de cada lista', () => {
    const p = fusionar([['a', 'b'], ['b']])
    expect(p.get('a')).toBeCloseTo(1 / 61, 12)
    expect(p.get('b')).toBeCloseTo(1 / 62 + 1 / 61, 12)
  })

  it('filtra lo visible antes de limitar: 30 notas ocultas no quitan sitio a las dos guías de Bea', async () => {
    const g1 = await doc('atlas', 'Informe mensual', 'Cómo preparar el informe.', 'guia')
    const g2 = await doc('atlas', 'Informe anual', 'Otro informe.', 'guia')
    for (let i = 0; i < 30; i++) {
      const n = await doc('atlas', `Informe privado ${i}`, 'informe informe informe')
      await cambiarAjuste(db, alba, T0, n, 'inherits_project', false)
    }
    const r = await buscar(db, bea, T0, { q: 'informes', limit: 5 })
    expect(r.results.map((x) => x.document.document_id).sort()).toEqual([g1, g2].sort())
    expect(r.next_cursor).toBeNull()
    expect(r.results.every((x) => x.match === 'palabras')).toBe(true)
  })

  it('filtra por proyecto y tipo, y no busca en proyectos que no se ven', async () => {
    const a = await doc('atlas', 'Despliegue', 'Pasos del despliegue.', 'guia')
    const b = await doc('boreal', 'Despliegue', 'Pasos del despliegue.', 'guia')
    expect((await ids(alba, 'despliegue')).sort()).toEqual([a, b].sort())
    expect(await ids(alba, 'despliegue', { project_ids: ['boreal'] })).toEqual([b])
    expect(await ids(alba, 'despliegue', { types: ['nota'] })).toEqual([])
    expect(await ids(bea, 'despliegue')).toEqual([a])
    expect(await ids(bea, 'despliegue', { project_ids: ['boreal'] })).toEqual([])
  })

  it('lo usado por una persona sube solo para ella; lo fijado va siempre primero', async () => {
    const a = await doc('atlas', 'Receta de paella', 'La paella lleva arroz.')
    const b = await doc('atlas', 'Receta de paella valenciana', 'Arroz y caldo.')
    expect(await ids(alba, 'paella')).toEqual([a, b])
    await leerDocumento(db, alba, T0, b, true)
    expect(await ids(alba, 'paella')).toEqual([b, a])
    expect(await ids(bea, 'paella')).toEqual([a, b])
    await cambiarAjuste(db, alba, T0, a, 'pinned', true)
    expect(await ids(alba, 'paella')).toEqual([a, b])
  })

  it('las notas privadas de Alba que encajan mejor no mueven el orden de Bea, ni buscar cuenta como uso', async () => {
    // Significado falso: «deshacer» es la consulta misma, «anular» se le parece (coseno 0,9) y lo demás no se parece.
    const vector = (x: number, y: number) => [x, y, ...new Array<number>(1022).fill(0)]
    const significado: Embedder = {
      model: 'falso',
      dimensions: 1024,
      similarityThreshold: 0.5,
      async embed(textos: string[]): Promise<number[][]> {
        return textos.map((t) => (t === 'revertir' || /deshacer/i.test(t) ? vector(1, 0) : /anular/i.test(t) ? vector(0.9, Math.sqrt(0.19)) : vector(0, 1)))
      },
    }
    const a = await doc('atlas', 'Revertir una entrega', 'Pasos.') // palabras, 1.º de lo visible
    const c = await doc('atlas', 'Deshacer cambios', 'Pasos.') // significado, 1.º
    const b = await doc('atlas', 'Anular la publicación', 'Pasos.') // significado, 2.º
    await indexarPendientes(db, significado)
    const orden = async () => (await buscar(db, bea, T0, { q: 'revertir' }, listaSignificado(db, significado))).results.map((r) => r.document.document_id)
    const antes = await orden()
    expect(antes.indexOf(a)).toBeLessThan(antes.indexOf(b))
    expect(antes).toContain(c)
    for (let i = 0; i < 5; i++) {
      const n = await doc('atlas', `Revertir revertir ${i}`, 'Revertir, revertir y revertir.')
      await cambiarAjuste(db, alba, T0, n, 'inherits_project', false)
    }
    expect(await orden()).toEqual(antes)
    expect((await db.query<{ n: string }>('SELECT count(*) AS n FROM document_uses'))[0]?.n).toBe(0)
  })

  it('una frase encuentra el documento con alguna de sus palabras: «qué hago antes de publicar» (prueba real de la web)', async () => {
    const guia = await doc('atlas', 'Publicar la web', 'Antes de publicar se vacía la caché.', 'guia')
    const otra = await doc('boreal', 'Avisos', 'Antes de publicar en Boreal se avisa al cliente.', 'guia')
    expect((await ids(alba, 'qué hago antes de publicar')).sort()).toEqual([guia, otra].sort())
    expect(await ids(alba, 'qué hago antes de publicar', { project_ids: ['atlas'] })).toEqual([guia])
    expect(await ids(bea, 'qué hago antes de publicar')).toEqual([guia])
    expect(await ids(alba, 'de la')).toEqual([])
  })

  it('pagina con un cursor opaco sin repetir ni saltar resultados', async () => {
    for (let i = 0; i < 25; i++) await doc('atlas', `Acta ${String(i).padStart(2, '0')}`, 'acta de la reunión')
    const vistos: string[] = []
    let cursor: string | undefined
    const tamanos: number[] = []
    do {
      const r = await buscar(db, bea, T0, { q: 'acta', limit: 10, cursor })
      tamanos.push(r.results.length)
      vistos.push(...r.results.map((x) => x.document.document_id))
      cursor = r.next_cursor ?? undefined
    } while (cursor)
    expect(tamanos).toEqual([10, 10, 5])
    expect(new Set(vistos).size).toBe(25)
    await expect(buscar(db, bea, T0, { q: 'acta', cursor: 'roto' })).rejects.toMatchObject({ code: 'INVALID' })
  })
  it('B4: con texto, lo fijado solo pasa delante si responde por palabras o por significado sobre el suelo; sin texto, va arriba', async () => {
    // Cosenos como los de bge-m3 (docs/plan/medidas/busqueda.md): 0,6 con el documento que responde, 0,45 con un fijado de
    // otro tema (sobre el suelo absoluto, pero a más de 0,05 del mejor) y 0,3 con lo que no tiene relación. «zanahoria
    // morada» queda entre 0,32 y 0,39 con todos: nada llega al suelo.
    const PUBLICAR = 'qué hago antes de publicar'
    const ZANAHORIA = 'zanahoria morada'
    const cerca: Record<string, number> = { 'Subir la web': 0.6, 'Proveedor de nóminas': 0.45 }
    const vector = (x: number, y: number, z: number) => [x, y, z, ...new Array<number>(1021).fill(0)]
    const realista: Embedder & { sueloBusqueda: number } = {
      model: 'falso',
      dimensions: 1024,
      similarityThreshold: 0.64,
      sueloBusqueda: SUELO_BGE_M3,
      async embed(textos: string[]): Promise<number[][]> {
        return textos.map((t) => {
          if (t === PUBLICAR) return vector(1, 0, 0)
          if (t === ZANAHORIA) return vector(0, Math.sqrt(0.84), 0.4)
          const c = cerca[t.split('\n')[0] ?? ''] ?? 0.3
          return vector(c, 0, Math.sqrt(1 - c * c))
        })
      },
    }
    const objetivo = await doc('atlas', 'Subir la web', 'Se vacía la caché del CDN y se comprueba la portada.', 'guia')
    const fijados = [
      await doc('atlas', 'Horario de la oficina', 'La oficina abre de 9 a 18.', 'hecho'),
      await doc('atlas', 'Cómo pedir vacaciones', 'En el formulario, con dos semanas de antelación.', 'guia'),
      await doc('atlas', 'Proveedor de nóminas', 'Las lleva la gestoría desde enero.', 'decision'),
    ]
    for (const f of fijados) await cambiarAjuste(db, alba, T0, f, 'pinned', true)
    await indexarPendientes(db, realista)
    const lista = listaSignificado(db, realista)
    const buscaBea = async (q: string, limit = 3) => (await buscar(db, bea, T0, { q, limit }, lista)).results.map((r) => r.document.document_id)
    expect(await buscaBea(PUBLICAR)).toEqual([objetivo])
    expect(await buscaBea(ZANAHORIA, 20)).toEqual([])
    const conPalabras = await doc('atlas', 'Antes de publicar, avisar', 'Se avisa al equipo por el canal.', 'guia')
    await cambiarAjuste(db, alba, T0, conPalabras, 'pinned', true)
    await indexarPendientes(db, realista)
    expect(await buscaBea(PUBLICAR)).toEqual([conPalabras, objetivo])
    const sinTexto = (await buscar(db, bea, T0, { limit: 4 }, lista)).results
    expect(sinTexto.map((r) => r.pinned)).toEqual([true, true, true, true])
  })
})
