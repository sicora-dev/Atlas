// F10 · Significado: indexado pendiente que nunca bloquea, revisión vigente, lista «significado» solo con visibles
// (los más cercanos por encima del suelo medido de bge-m3, B4) y el adaptador de Ollama (sin red: `fetch` inyectado).
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Actor } from '../../src/acceso/acceso.js'
import { crearPglite, desdePglite } from '../../src/bd/conexion.js'
import { aplicarMigraciones } from '../../src/bd/migraciones.js'
import { buscar } from '../../src/dominio/busqueda.js'
import { actualizarDocumento, crearDocumento, leerDocumento } from '../../src/dominio/documentos.js'
import { crearEmbedderOllama, indexarPendientes, listaSignificado, MODELO_BGE_M3, SUELO_BGE_M3 } from '../../src/dominio/significado.js'
import type { Database, Embedder } from '../../src/dominio/tipos.js'

const T0 = new Date('2026-12-01T09:00:00.000Z')
const web = (user_id: string): Actor => ({ user_id, role: 'member', scope: null, key_permission: null, key_id: null })
const [alba, bea] = [web('alba'), web('bea')]
let db: Database

/** Embedder falso: cada concepto es una dimensión y la última es una base común, como en bge-m3 (B4): dos textos sin nada
 *  en común dan coseno 0,3 (bge-m3 da de 0,24 a 0,41 a lo que no tiene relación), no 0. Usa el suelo de bge-m3. */
const CONCEPTOS: Record<string, number> = { despido: 0, baja: 0, empleado: 0, paella: 1, arroz: 1, zanahoria: 2, morada: 2 }
function embedderFalso(): Embedder & { caido: boolean; sueloBusqueda: number } {
  const e = {
    model: 'falso',
    dimensions: 1024,
    similarityThreshold: 0.5,
    sueloBusqueda: SUELO_BGE_M3,
    caido: false,
    async embed(textos: string[]): Promise<number[][]> {
      if (e.caido) throw new Error('caído')
      return textos.map((t) => {
        const v = new Array<number>(1024).fill(0)
        for (const p of t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z]+/)) {
          const c = CONCEPTOS[p]
          if (c !== undefined) v[c] = 1
        }
        v[1023] = Math.sqrt(3 / 7) // base común: coseno 0,3 entre dos conceptos distintos
        return v
      })
    },
  }
  return e
}
const doc = async (project_id: string, title: string, body: string) => crearDocumento(db, alba, T0, { project_id, type: 'guia', title, body })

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

describe('significado', () => {
  it('indexa los pendientes una vez; si el servicio no responde, se guarda igual y queda pendiente', async () => {
    const e = embedderFalso()
    e.caido = true
    const d = await doc('atlas', 'Cómo tramitar un despido', 'Plazos.')
    expect(d.indexed).toBe(false)
    expect(await indexarPendientes(db, e)).toBe(0)
    e.caido = false
    await doc('atlas', 'Receta de paella', 'Arroz.')
    expect(await indexarPendientes(db, e)).toBe(2)
    expect(await indexarPendientes(db, e)).toBe(0)
    expect((await leerDocumento(db, alba, T0, d.document_id, false)).indexed).toBe(true)
  })

  it('un documento que el modelo rechaza no frena a los demás: 40 indexados y él sigue pendiente', async () => {
    const e = embedderFalso()
    const normal = e.embed.bind(e)
    e.embed = async (textos: string[]) => {
      if (textos.some((t) => t.includes('VENENO'))) throw new Error('el modelo rechaza la entrada')
      return normal(textos)
    }
    // El envenenado es el más antiguo: va en el primer lote de cada pasada.
    await crearDocumento(db, alba, new Date(T0.getTime() - 60000), { project_id: 'atlas', type: 'nota', title: 'VENENO', body: 'Texto que el modelo rechaza.' })
    for (let i = 0; i < 40; i++) await doc('atlas', `Guía ${i}`, 'Texto normal.')
    const pendientes = async () =>
      Number((await db.query<{ n: string }>('SELECT count(*) AS n FROM documents WHERE embedding IS NULL OR embedding_revision_id IS DISTINCT FROM revision_id'))[0]?.n)
    expect(await indexarPendientes(db, e)).toBe(40)
    expect(await pendientes()).toBe(1)
    expect(await indexarPendientes(db, e)).toBe(0)
    expect(await pendientes()).toBe(1)
  })

  it('con el servicio caído, una pasada hace dos llamadas (el lote y un texto corto) y deja todo pendiente', async () => {
    const e = embedderFalso()
    const normal = e.embed.bind(e)
    let llamadas = 0
    e.embed = async (textos: string[]) => {
      llamadas++
      return normal(textos)
    }
    for (let i = 0; i < 5; i++) await doc('atlas', `Guía ${i}`, 'Texto normal.')
    e.caido = true
    expect(await indexarPendientes(db, e)).toBe(0)
    expect(llamadas).toBe(2)
  })

  it('editar deja el documento pendiente otra vez, porque cambia la revisión', async () => {
    const e = embedderFalso()
    const d = await doc('atlas', 'Cómo tramitar un despido', 'Plazos.')
    await indexarPendientes(db, e)
    const nuevo = await actualizarDocumento(db, alba, T0, d.document_id, d.revision_id, { body: 'Plazos y preaviso.' })
    expect(nuevo.indexed).toBe(false)
    expect(await indexarPendientes(db, e)).toBe(1)
  })

  it('la lista «significado» trae los visibles más cercanos sobre el suelo (B4), y nunca lo que no se ve', async () => {
    const e = embedderFalso()
    const despido = await doc('boreal', 'Cómo tramitar un despido', 'Plazos.')
    const paella = await doc('atlas', 'Receta de paella', 'Arroz.')
    await indexarPendientes(db, e)
    const lista = listaSignificado(db, e)
    expect(await lista('baja de un empleado', alba, {})).toEqual([despido.document_id])
    expect(await lista('baja de un empleado', bea, {})).toEqual([])
    expect(await lista('paella', bea, {})).toEqual([paella.document_id])
    expect(await lista('zanahoria morada', alba, {})).toEqual([])
    const r = await buscar(db, alba, T0, { q: 'baja de un empleado' }, lista)
    expect(r.results.map((x) => [x.document.document_id, x.match])).toEqual([[despido.document_id, 'significado']])
    expect((await buscar(db, alba, T0, { q: 'zanahoria morada' }, lista)).results).toEqual([])
    for (let i = 0; i < 25; i++) await doc('atlas', `Paella ${i}`, 'Arroz.')
    await indexarPendientes(db, e)
    expect((await lista('paella', alba, {})).length).toBe(20)
    e.caido = true
    expect(await lista('baja de un empleado', alba, {})).toEqual([])
  })

  it('el adaptador de Ollama pide /api/embed con bge-m3:567m (la etiqueta fijada), lleva el suelo medido y lanza si la respuesta no sirve', async () => {
    const pedidas: { url: string; cuerpo: unknown }[] = []
    const pedir = (async (url: string, init?: RequestInit) => {
      pedidas.push({ url, cuerpo: JSON.parse(String(init?.body)) })
      return new Response(JSON.stringify({ embeddings: [[0.1, 0.2]] }), { status: 200 })
    }) as typeof fetch
    const e = crearEmbedderOllama('http://127.0.0.1:11434/', 0.6, pedir)
    expect([e.model, e.dimensions, e.similarityThreshold, e.sueloBusqueda]).toEqual(['bge-m3:567m', 1024, 0.6, 0.415])
    expect(await e.embed(['hola'])).toEqual([[0.1, 0.2]])
    expect(pedidas).toEqual([{ url: 'http://127.0.0.1:11434/api/embed', cuerpo: { model: 'bge-m3:567m', input: ['hola'] } }])
    await expect(e.embed(['a', 'b'])).rejects.toThrow('Ollama sin embeddings')
    const caido = crearEmbedderOllama('http://x', 0.6, (async () => new Response('', { status: 500 })) as typeof fetch)
    await expect(caido.embed(['a'])).rejects.toThrow('Ollama respondió 500')
  })

  it('el Compose descarga justo el modelo que pide la app (bge-m3:567m)', () => {
    const compose = readFileSync(fileURLToPath(new URL('../../compose.yaml', import.meta.url)), 'utf8')
    expect(compose).toContain(`ollama pull ${MODELO_BGE_M3};`)
  })
})
