// Búsqueda híbrida (D9) con fusión RRF (Cormack, Clarke y Büttcher, SIGIR 2009, k = 60) y activación (D8).
// Esta ficha trae las listas «palabras» y «activación»; la lista «significado» la añade la ficha F10 por el
// parámetro `significado`. Todo sale de la vista de visibles ANTES de ordenar o limitar (D6b).
// «Palabras» pide alguna de las palabras con significado de la consulta (O entre lexemas, sin palabras vacías del
// español), ordenadas por ts_rank_cd: los agentes y las personas buscan con frases (prueba real de la web, B3).
import { paramsVisibles, VISIBLES_SQL, type Actor } from '../acceso/acceso.js'
import { ACTIVACION_SQL } from './documentos.js'
import { ErrorApi } from './errores.js'
import type { Database, DocType, SearchResponse, SearchResult } from './tipos.js'

export const K_RRF = 60
export const MAX_LISTA = 200

export interface FiltrosBusqueda {
  q?: string
  project_ids?: string[]
  types?: DocType[]
  limit?: number
  cursor?: string
}
/** Lista «significado» (F10): ids visibles ordenados por coseno, ya filtrados con los mismos filtros. */
export type ListaSignificado = (q: string, actor: Actor, filtros: FiltrosBusqueda) => Promise<string[]>

/** RRF: suma 1/(k + rango) de cada lista donde aparece el documento (rango desde 1). */
export function fusionar(listas: string[][]): Map<string, number> {
  const puntos = new Map<string, number>()
  for (const lista of listas) lista.forEach((id, i) => puntos.set(id, (puntos.get(id) ?? 0) + 1 / (K_RRF + i + 1)))
  return puntos
}

function desplazamiento(cursor: string | undefined): number {
  if (!cursor) return 0
  try {
    const o = (JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as { o?: unknown }).o
    if (typeof o === 'number' && Number.isInteger(o) && o >= 0) return o
  } catch {
    // cursor roto: INVALID abajo
  }
  throw new ErrorApi('INVALID')
}

interface FilaDoc {
  id: string
  project_id: string
  project_name: string
  type: DocType
  title: string
  body: string
  tags: string[]
  pinned: boolean
  updated_at: Date
  b: number | null
}

const SQL_DOCS = `SELECT d.id, d.project_id, p.name AS project_name, d.type, d.title, d.body, d.tags, d.pinned, d.updated_at, ${ACTIVACION_SQL} AS b
  FROM ${VISIBLES_SQL} v JOIN documents d ON d.id = v.document_id JOIN projects p ON p.id = d.project_id
  WHERE ($4::text[] IS NULL OR d.project_id = ANY ($4::text[])) AND ($5::text[] IS NULL OR d.type = ANY ($5::text[]))`

export async function buscar(db: Database, actor: Actor, ahora: Date, f: FiltrosBusqueda, significado?: ListaSignificado): Promise<SearchResponse> {
  const limite = Math.min(Math.max(Math.trunc(f.limit ?? 20), 1), 50)
  const desde = desplazamiento(f.cursor)
  const base = [...paramsVisibles(actor), ahora, f.project_ids?.length ? f.project_ids : null, f.types?.length ? f.types : null]
  const q = (f.q ?? '').trim()
  let orden: FilaDoc[]
  const coincide = new Map<string, SearchResult['match']>()
  if (q === '') {
    orden = await db.query<FilaDoc>(`${SQL_DOCS} ORDER BY d.pinned DESC, b DESC NULLS LAST, d.updated_at DESC, d.id`, base)
  } else {
    const palabras = (
      await db.query<{ id: string }>(
        `SELECT d.id FROM ${VISIBLES_SQL} v JOIN documents d ON d.id = v.document_id,
           (SELECT replace(plainto_tsquery('spanish', cb_sin_acentos($6))::text, ' & ', ' | ')::tsquery AS tq) c
         WHERE d.search_vector @@ tq AND ($4::text[] IS NULL OR d.project_id = ANY ($4::text[])) AND ($5::text[] IS NULL OR d.type = ANY ($5::text[]))
           AND $3::timestamptz IS NOT NULL
         ORDER BY ts_rank_cd(d.search_vector, tq) DESC, d.id LIMIT ${MAX_LISTA}`,
        [...base, q],
      )
    ).map((r) => r.id)
    let sentido: string[] = []
    if (significado) sentido = (await significado(q, actor, f)).slice(0, MAX_LISTA)
    const candidatos = [...new Set([...palabras, ...sentido])]
    for (const id of candidatos) coincide.set(id, palabras.includes(id) && sentido.includes(id) ? 'ambos' : palabras.includes(id) ? 'palabras' : 'significado')
    const filas = candidatos.length === 0 ? [] : await db.query<FilaDoc>(`${SQL_DOCS} AND d.id = ANY ($6::text[])`, [...base, candidatos])
    const activacion = filas.filter((r) => r.b !== null).sort((x, y) => (y.b as number) - (x.b as number) || x.id.localeCompare(y.id)).map((r) => r.id)
    const puntos = fusionar([palabras, sentido, activacion])
    orden = filas.sort(
      (x, y) =>
        Number(y.pinned) - Number(x.pinned) ||
        (puntos.get(y.id) ?? 0) - (puntos.get(x.id) ?? 0) ||
        y.updated_at.getTime() - x.updated_at.getTime() ||
        x.id.localeCompare(y.id),
    )
  }
  const pagina = orden.slice(desde, desde + limite)
  return {
    results: pagina.map((r) => ({
      document: { document_id: r.id, project_id: r.project_id, project_name: r.project_name, type: r.type, title: r.title },
      snippet: r.body.slice(0, 240),
      tags: r.tags,
      pinned: r.pinned,
      match: coincide.get(r.id) ?? 'palabras',
    })),
    next_cursor: desde + limite < orden.length ? Buffer.from(JSON.stringify({ o: desde + limite })).toString('base64url') : null,
  }
}
