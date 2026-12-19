// Grafo (PETICION 7; D6b, D6d): todo lo visible, aislados incluidos. Los filtros de proyecto y tipo eligen los
// nodos; los de tipo de enlace y «solo entre proyectos» eligen solo los enlaces (los nodos no cambian, como en la web).
// Un enlace sale solo si sus dos extremos están en la escena. Por encima de 500 nodos o 2000 enlaces: too_big.
import { paramsVisibles, VISIBLES_SQL, type Actor } from '../acceso/acceso.js'
import type { Database, DocType, GraphEdge, GraphNode, GraphScene, LinkType } from './tipos.js'

export const MAX_NODOS = 500
export const MAX_ENLACES = 2000

export interface FiltrosGrafo {
  project_ids?: string[]
  types?: DocType[]
  link_types?: LinkType[]
  cross_only?: boolean
}

const DEMASIADO: GraphScene = { nodes: [], edges: [], too_big: true }

export async function escenaGrafo(db: Database, actor: Actor, f: FiltrosGrafo): Promise<GraphScene> {
  const nodos = await db.query<Omit<GraphNode, 'degree'>>(
    `SELECT d.id AS document_id, d.project_id, p.name AS project_name, d.type, d.title, d.pinned
     FROM ${VISIBLES_SQL} v JOIN documents d ON d.id = v.document_id JOIN projects p ON p.id = d.project_id
     WHERE ($3::text[] IS NULL OR d.project_id = ANY ($3::text[])) AND ($4::text[] IS NULL OR d.type = ANY ($4::text[]))
     ORDER BY d.id LIMIT ${MAX_NODOS + 1}`,
    [...paramsVisibles(actor), f.project_ids?.length ? f.project_ids : null, f.types?.length ? f.types : null],
  )
  if (nodos.length > MAX_NODOS) return DEMASIADO
  const ids = nodos.map((n) => n.document_id)
  const enlaces = await db.query<GraphEdge>(
    `SELECT l.from_document_id, l.to_document_id, l.type, (a.project_id <> b.project_id) AS cross_project
     FROM document_links l JOIN documents a ON a.id = l.from_document_id JOIN documents b ON b.id = l.to_document_id
     WHERE l.from_document_id = ANY ($1::text[]) AND l.to_document_id = ANY ($1::text[])
       AND ($2::text[] IS NULL OR l.type = ANY ($2::text[])) AND (NOT $3::boolean OR a.project_id <> b.project_id)
     ORDER BY l.from_document_id, l.to_document_id, l.type LIMIT ${MAX_ENLACES + 1}`,
    [ids, f.link_types?.length ? f.link_types : null, f.cross_only === true],
  )
  if (enlaces.length > MAX_ENLACES) return DEMASIADO
  const grado = new Map<string, number>()
  for (const e of enlaces) {
    grado.set(e.from_document_id, (grado.get(e.from_document_id) ?? 0) + 1)
    grado.set(e.to_document_id, (grado.get(e.to_document_id) ?? 0) + 1)
  }
  return { nodes: nodos.map((n) => ({ ...n, degree: grado.get(n.document_id) ?? 0 })), edges: enlaces, too_big: false }
}
