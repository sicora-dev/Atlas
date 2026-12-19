// Búsqueda por significado (D9): embeddings de bge-m3 por Ollama, indexado que nunca bloquea el guardado y
// la lista «significado» de la búsqueda híbrida, siempre sobre documentos visibles (D6e).
import { paramsVisibles, VISIBLES_SQL, type Actor } from '../acceso/acceso.js'
import type { FiltrosBusqueda, ListaSignificado } from './busqueda.js'
import type { Database, Embedder } from './tipos.js'

/** Coseno mínimo de bge-m3 para «dice lo mismo»: el que maximiza F1 en el corpus sintético de docs/plan/medidas/umbral.md
 *  (ficha F15; 60 pares en español: F1 0,879, precisión 0,806, exhaustividad 0,967; medido 0,6405, se redondea a 0,64 sin
 *  cambiar ningún par). Se vuelve a medir con `npx tsx scripts/medir-umbral.ts` si cambia el modelo. */
export const UMBRAL_BGE_M3 = 0.64

/** Etiqueta fijada de bge-m3 (revisión B2; Compose: `ollama pull bge-m3:567m`). En el registro de Ollama
 *  (https://registry.ollama.ai/v2/library/bge-m3/manifests/567m, consultado el 18-12-2026) su manifiesto es idéntico byte a
 *  byte al de `latest` y su sha256 es HUELLA_BGE_M3: el mismo modelo con el que se midieron el umbral y la búsqueda. */
export const MODELO_BGE_M3 = 'bge-m3:567m'
export const HUELLA_BGE_M3 = '7907646426070047a77226ac3e684fbbe8410524f7b4a74d02837e43f2146bab'

/** Suelo de la lista «significado» con bge-m3 (B4, docs/plan/medidas/busqueda.md): un documento entra si su coseno con la
 *  consulta llega a SUELO_BGE_M3 y no queda a más de MARGEN_SIGNIFICADO del mejor visible. Medido con 55 consultas sobre
 *  documentos largos y cortos: lo que no tiene relación no pasó de 0,4108; lo que responde sin compartir palabras empezó en
 *  0,4223 (documentos largos), y lo que responde nunca quedó a más de 0,0366 del mejor. */
export const SUELO_BGE_M3 = 0.415
export const MARGEN_SIGNIFICADO = 0.05

/** Embedder con el suelo de la búsqueda (B4). Sin `sueloBusqueda` (un embedder sin medir, como el falso de las pruebas de
 *  aceptación) no hay suelo ni margen: entran los más cercanos con coseno > 0, como antes. */
export type EmbedderConSuelo = Embedder & { sueloBusqueda?: number }

/** Embedder de Ollama (POST /api/embed). El umbral lo da la medida de docs/plan/medidas/umbral.md (ficha F15) y el suelo
 *  de la búsqueda, la de docs/plan/medidas/busqueda.md (B4). */
export function crearEmbedderOllama(url: string, umbral: number, pedir: typeof fetch = fetch, modelo: string = MODELO_BGE_M3): Embedder & { sueloBusqueda: number } {
  return {
    model: modelo,
    dimensions: 1024,
    similarityThreshold: umbral,
    sueloBusqueda: SUELO_BGE_M3,
    async embed(textos: string[]): Promise<number[][]> {
      const r = await pedir(`${url.replace(/\/+$/, '')}/api/embed`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ model: modelo, input: textos }),
        signal: AbortSignal.timeout(30_000),
      })
      if (!r.ok) throw new Error(`Ollama respondió ${r.status}`)
      const datos = (await r.json()) as { embeddings?: number[][] }
      if (!Array.isArray(datos.embeddings) || datos.embeddings.length !== textos.length) throw new Error('Ollama sin embeddings')
      return datos.embeddings
    },
  }
}

/** Texto que se indexa: título, etiquetas y los primeros 8.000 caracteres del cuerpo. */
export function textoParaIndexar(d: { title: string; tags: string[]; body: string }): string {
  return `${d.title}\n${d.tags.join(' ')}\n${d.body.slice(0, 8000)}`
}

const comoVector = (v: number[]) => `[${v.join(',')}]`

async function embeberUno(embedder: Embedder, texto: string): Promise<number[] | undefined> {
  try {
    return (await embedder.embed([texto]))[0]
  } catch {
    return undefined
  }
}

/** ¿Responde el servicio? Un texto corto que cualquier modelo acepta. */
async function responde(embedder: Embedder): Promise<boolean> {
  return (await embeberUno(embedder, 'prueba'))?.length === embedder.dimensions
}

/** Indexa los documentos pendientes (sin vector o con vector de otra revisión). El guardado ya ocurrió y la búsqueda
 *  por palabras sigue funcionando: lo que no se indexa queda pendiente para la siguiente llamada. Si un lote falla
 *  (revisión F1-F14, I2):
 *  - si el servicio tampoco responde a un texto corto, no está: se para y todo sigue pendiente;
 *  - si responde, falla algún documento: se reintenta uno a uno y el que falla se salta en esta pasada. */
export async function indexarPendientes(db: Database, embedder: Embedder, lote = 32): Promise<number> {
  let hechos = 0
  const saltados: string[] = []
  for (;;) {
    const pendientes = await db.query<{ id: string; revision_id: string; title: string; tags: string[]; body: string }>(
      `SELECT id, revision_id, title, tags, body FROM documents
       WHERE (embedding IS NULL OR embedding_revision_id IS DISTINCT FROM revision_id) AND id <> ALL ($2::text[])
       ORDER BY updated_at, id LIMIT $1`,
      [lote, saltados],
    )
    if (pendientes.length === 0) return hechos
    let vectores: Array<number[] | undefined>
    try {
      vectores = await embedder.embed(pendientes.map(textoParaIndexar))
    } catch {
      if (!(await responde(embedder))) return hechos
      vectores = []
      for (const d of pendientes) vectores.push(await embeberUno(embedder, textoParaIndexar(d)))
    }
    for (const [i, d] of pendientes.entries()) {
      const v = vectores[i]
      if (!v || v.length !== embedder.dimensions) {
        saltados.push(d.id)
        continue
      }
      const filas = await db.query('UPDATE documents SET embedding = $2::vector, embedding_revision_id = $3 WHERE id = $1 AND revision_id = $3 RETURNING id', [
        d.id,
        comoVector(v),
        d.revision_id,
      ])
      hechos += filas.length
    }
  }
}

/** Documentos que aporta la lista «significado» a la búsqueda: los más cercanos entre los visibles. */
export const N_SIGNIFICADO = 20

/** Lista «significado» para `buscar`: los N_SIGNIFICADO visibles más cercanos, indexados en su revisión vigente, que
 *  responden a la consulta: coseno > 0 y, si el embedder trae su suelo medido, ≥ ese suelo y a no más de MARGEN_SIGNIFICADO
 *  del mejor visible (B4).
 *  Así un fijado sin relación no entra y no pasa delante (revisión B3, I1). El umbral de «dice lo mismo» (0,64) se queda
 *  para las sugerencias: una pregunta corta contra un documento largo da cosenos más bajos (docs/plan/medidas/busqueda.md). */
export function listaSignificado(db: Database, embedder: EmbedderConSuelo): ListaSignificado {
  return async (q: string, actor: Actor, f: FiltrosBusqueda): Promise<string[]> => {
    let v: number[] | undefined
    try {
      v = (await embedder.embed([q]))[0]
    } catch {
      return []
    }
    if (!v || v.length !== embedder.dimensions) return []
    const filas = await db.query<{ id: string; c: number }>(
      `SELECT d.id, 1 - (d.embedding <=> $5::vector) AS c FROM ${VISIBLES_SQL} v JOIN documents d ON d.id = v.document_id
       WHERE d.embedding IS NOT NULL AND d.embedding_revision_id = d.revision_id
         AND ($3::text[] IS NULL OR d.project_id = ANY ($3::text[])) AND ($4::text[] IS NULL OR d.type = ANY ($4::text[]))
         AND 1 - (d.embedding <=> $5::vector) > 0 AND 1 - (d.embedding <=> $5::vector) >= $6
       ORDER BY d.embedding <=> $5::vector, d.id LIMIT ${N_SIGNIFICADO}`,
      [...paramsVisibles(actor), f.project_ids?.length ? f.project_ids : null, f.types?.length ? f.types : null, comoVector(v), embedder.sueloBusqueda ?? 0],
    )
    if (embedder.sueloBusqueda === undefined) return filas.map((r) => r.id)
    const mejor = Number(filas[0]?.c ?? 0)
    return filas.filter((r) => Number(r.c) >= mejor - MARGEN_SIGNIFICADO).map((r) => r.id)
  }
}
