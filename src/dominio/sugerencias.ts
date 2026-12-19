// Sugerencias entre proyectos (PETICION 9; PLAN-V1 §9; D6e): desde un documento legible, hasta 5 documentos legibles
// de OTROS proyectos sin enlace con él, con el motivo más fuerte en llano. Señales, en este orden: vecinos visibles en
// común, etiquetas en común, Jaccard de raíces ≥ 0,20 y coseno ≥ umbral del embedder. No crea enlaces. El origen y sus
// vecinos también salen de la vista en la misma sentencia (revisión F1-F14, m1).
import { paramsVisibles, permisoDocumento, VISIBLES_SQL, type Actor } from '../acceso/acceso.js'
import { ErrorApi } from './errores.js'
import type { Database, DocType, Embedder, Suggestion } from './tipos.js'

export const MIN_JACCARD = 0.2
export const MAX_SUGERENCIAS = 5

interface Fila {
  id: string
  project_id: string
  project_name: string
  type: DocType
  title: string
  vecinos: number
  vecino: string | null
  etiquetas: number
  etiqueta: string | null
  jaccard: number
  coseno: number | null
}

const SQL_SUGERENCIAS = `WITH vis AS (SELECT v.document_id FROM ${VISIBLES_SQL} v),
o AS (SELECT d.id, d.project_id, d.tags, tsvector_to_array(d.search_vector) AS raices,
             CASE WHEN d.embedding_revision_id = d.revision_id THEN d.embedding END AS emb
      FROM vis JOIN documents d ON d.id = vis.document_id WHERE d.id = $3),
vec AS (SELECT CASE WHEN l.from_document_id = o.id THEN l.to_document_id ELSE l.from_document_id END AS id
        FROM o JOIN document_links l ON l.from_document_id = o.id OR l.to_document_id = o.id),
s AS (
  SELECT d.id, d.project_id, p.name AS project_name, d.type, d.title,
    (SELECT count(DISTINCT n.id) FROM vec n
       WHERE n.id IN (SELECT document_id FROM vis) AND EXISTS (SELECT 1 FROM document_links l
         WHERE (l.from_document_id = d.id AND l.to_document_id = n.id) OR (l.from_document_id = n.id AND l.to_document_id = d.id)))::int AS vecinos,
    (SELECT min(x.title) FROM vec n JOIN documents x ON x.id = n.id
       WHERE n.id IN (SELECT document_id FROM vis) AND EXISTS (SELECT 1 FROM document_links l
         WHERE (l.from_document_id = d.id AND l.to_document_id = n.id) OR (l.from_document_id = n.id AND l.to_document_id = d.id))) AS vecino,
    (SELECT count(*) FROM unnest(d.tags) t WHERE t = ANY (o.tags))::int AS etiquetas,
    (SELECT min(t) FROM unnest(d.tags) t WHERE t = ANY (o.tags)) AS etiqueta,
    coalesce((SELECT count(*) FROM unnest(tsvector_to_array(d.search_vector)) r WHERE r = ANY (o.raices))::float8
      / nullif((SELECT count(*) FROM (SELECT unnest(tsvector_to_array(d.search_vector)) UNION SELECT unnest(o.raices)) u), 0), 0) AS jaccard,
    CASE WHEN d.embedding_revision_id = d.revision_id AND o.emb IS NOT NULL THEN 1 - (d.embedding <=> o.emb) END AS coseno
  FROM vis JOIN documents d ON d.id = vis.document_id JOIN projects p ON p.id = d.project_id CROSS JOIN o
  WHERE d.project_id <> o.project_id
    AND NOT EXISTS (SELECT 1 FROM document_links l WHERE (l.from_document_id = o.id AND l.to_document_id = d.id) OR (l.from_document_id = d.id AND l.to_document_id = o.id))
)
SELECT * FROM s WHERE vecinos > 0 OR etiquetas > 0 OR jaccard >= $5 OR coseno >= $4
ORDER BY vecinos DESC, etiquetas DESC, jaccard DESC, coseno DESC NULLS LAST, id LIMIT ${MAX_SUGERENCIAS}`

/** Texto literal del motivo (PLAN-V1 §9): la señal más fuerte que tenga. */
export function motivo(f: Pick<Fila, 'vecinos' | 'vecino' | 'etiquetas' | 'etiqueta' | 'jaccard'>): string {
  if (f.vecinos > 0) return `Los dos están enlazados con "${f.vecino}"`
  if (f.etiquetas > 0) return `Comparten la etiqueta "${f.etiqueta}"`
  if (f.jaccard >= MIN_JACCARD) return 'Usan muchas palabras en común'
  return 'Dicen algo parecido con otras palabras'
}

export async function sugerencias(db: Database, actor: Actor, documentId: string, embedder: Embedder): Promise<Suggestion[]> {
  if ((await permisoDocumento(db, actor, documentId)) === 'none') throw new ErrorApi('NOT_FOUND')
  const filas = await db.query<Fila>(SQL_SUGERENCIAS, [...paramsVisibles(actor), documentId, embedder.similarityThreshold, MIN_JACCARD])
  return filas.map((f) => ({
    document: { document_id: f.id, project_id: f.project_id, project_name: f.project_name, type: f.type, title: f.title },
    reason: motivo(f),
  }))
}
