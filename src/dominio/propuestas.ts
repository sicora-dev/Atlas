// Bandeja de consolidación (D7; PLAN-V1 §10): un agente propone una síntesis a partir de 1 a 10 episodios del
// mismo proyecto; una persona que escribe en el proyecto y lee todas las fuentes la confirma (con cambios) o la
// descarta. Confirmar crea el documento (hereda el proyecto; autor = quien confirma) y un `se_basa_en` a cada fuente.
import { randomUUID } from 'node:crypto'
import { clavePermiteEscribir, paramsVisibles, puedeCrearEn, VISIBLES_SQL, type Actor } from '../acceso/acceso.js'
import { leerDocumento, normalizarEtiquetas } from './documentos.js'
import { ErrorApi } from './errores.js'
import { quitarPrivado } from './limpieza.js'
import type { Database, Document, DocType, Proposal, SynthesisType } from './tipos.js'

export const TIPOS_SINTESIS: SynthesisType[] = ['hecho', 'decision', 'guia', 'concepto']

export interface NuevaPropuesta {
  project_id: string
  source_document_ids: string[]
  type: SynthesisType
  title: string
  body: string
  tags?: string[]
}
export interface CambiosPropuesta {
  title?: string
  body?: string
  tags?: string[]
}

function texto(v: unknown, min: number, max: number): string {
  if (typeof v !== 'string' || v.length < min || v.length > max) throw new ErrorApi('INVALID')
  return v
}

/** consolidation_propose (lo llamará la ficha MCP): FORBIDDEN sin escritura; INVALID si las fuentes no sirven. */
export async function proponer(db: Database, actor: Actor, ahora: Date, p: NuevaPropuesta): Promise<{ proposal_id: string }> {
  if (!clavePermiteEscribir(actor)) throw new ErrorApi('FORBIDDEN')
  const puede = await puedeCrearEn(db, actor, String(p.project_id))
  if (puede === 'none') throw new ErrorApi('NOT_FOUND')
  if (puede === 'read') throw new ErrorApi('FORBIDDEN')
  if (!TIPOS_SINTESIS.includes(p.type)) throw new ErrorApi('INVALID')
  const title = texto(p.title, 1, 200)
  const body = texto(p.body, 0, 100000)
  const tags = normalizarEtiquetas(p.tags)
  const fuentes = Array.isArray(p.source_document_ids) ? [...new Set(p.source_document_ids.map(String))] : []
  if (fuentes.length < 1 || fuentes.length > 10) throw new ErrorApi('INVALID')
  const validas = await db.query<{ id: string }>(
    `SELECT d.id FROM ${VISIBLES_SQL} v JOIN documents d ON d.id = v.document_id
     WHERE d.id = ANY ($3::text[]) AND d.type = 'episodio' AND d.project_id = $4`,
    [...paramsVisibles(actor), fuentes, p.project_id],
  )
  if (validas.length !== fuentes.length) throw new ErrorApi('INVALID')
  const id = randomUUID()
  await db.query(
    `INSERT INTO proposals (id, project_id, proposed_by, type, title, body, tags, source_document_ids, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [id, p.project_id, actor.user_id, p.type, title, body, tags, fuentes, ahora],
  )
  return { proposal_id: id }
}

interface FilaPropuesta {
  id: string
  project_id: string
  project_name: string
  type: SynthesisType
  title: string
  body: string
  tags: string[]
  source_document_ids: string[]
  proposed_by: string
  created_at: Date
}

/** Propuestas pendientes que el actor puede decidir: escribe en el proyecto y lee TODAS las fuentes. */
export async function bandeja(db: Database, actor: Actor): Promise<Proposal[]> {
  const filas = await db.query<FilaPropuesta>(
    `SELECT pr.id, pr.project_id, p.name AS project_name, pr.type, pr.title, pr.body, pr.tags, pr.source_document_ids,
            u.display_name AS proposed_by, pr.created_at
     FROM proposals pr JOIN projects p ON p.id = pr.project_id JOIN users u ON u.id = pr.proposed_by
     WHERE pr.status = 'pendiente'
       AND NOT EXISTS (SELECT 1 FROM unnest(pr.source_document_ids) AS s(id)
                       WHERE s.id NOT IN (SELECT v.document_id FROM ${VISIBLES_SQL} v))
     ORDER BY pr.created_at, pr.id`,
    paramsVisibles(actor),
  )
  const escribe = new Map<string, boolean>()
  for (const f of filas) if (!escribe.has(f.project_id)) escribe.set(f.project_id, (await puedeCrearEn(db, actor, f.project_id)) === 'write')
  const mias = filas.filter((f) => escribe.get(f.project_id))
  const ids = [...new Set(mias.flatMap((f) => f.source_document_ids))]
  // Las fuentes se leen con la vista en la misma sentencia: si alguna dejó de ser legible desde la primera consulta,
  // la propuesta ya no es para este actor (lee TODAS las fuentes) y no sale (revisión F1-F14, m1).
  const fuentes = await db.query<{ id: string; project_id: string; project_name: string; type: DocType; title: string }>(
    `SELECT d.id, d.project_id, p.name AS project_name, d.type, d.title
     FROM ${VISIBLES_SQL} v JOIN documents d ON d.id = v.document_id JOIN projects p ON p.id = d.project_id
     WHERE d.id = ANY ($3::text[])`,
    [...paramsVisibles(actor), ids],
  )
  const porId = new Map(fuentes.map((d) => [d.id, { document_id: d.id, project_id: d.project_id, project_name: d.project_name, type: d.type, title: d.title }]))
  return mias.filter((f) => f.source_document_ids.every((s) => porId.has(s))).map((f) => ({
    proposal_id: f.id, project_id: f.project_id, project_name: f.project_name, type: f.type, title: f.title, body: f.body, tags: f.tags,
    sources: f.source_document_ids.flatMap((s) => porId.get(s) ?? []), proposed_by: f.proposed_by, created_at: f.created_at.toISOString(),
  }))
}

async function propuestaDecidible(db: Database, actor: Actor, id: string): Promise<Proposal> {
  if (!clavePermiteEscribir(actor)) throw new ErrorApi('FORBIDDEN')
  const p = (await bandeja(db, actor)).find((x) => x.proposal_id === id)
  if (!p) throw new ErrorApi('NOT_FOUND')
  return p
}

/** Confirma con cambios opcionales, en una transacción. Si otra persona la decidió antes: NOT_FOUND. */
export async function confirmarPropuesta(db: Database, actor: Actor, ahora: Date, id: string, c: CambiosPropuesta): Promise<Document> {
  const p = await propuestaDecidible(db, actor, id)
  // Lo marcado <private> no se guarda nunca, tampoco al confirmar desde la web (B4; revisión B3, m2). Las etiquetas ya
  // lo quitan en normalizarEtiquetas.
  const sinPrivado = (v: unknown): unknown => (typeof v === 'string' ? quitarPrivado(v) : v)
  const title = c.title === undefined ? p.title : texto(sinPrivado(c.title), 1, 200)
  const body = c.body === undefined ? p.body : texto(sinPrivado(c.body), 0, 100000)
  const tags = c.tags === undefined ? p.tags : normalizarEtiquetas(c.tags)
  const documentId = randomUUID()
  await db.transaction(async (tx) => {
    const marcada = await tx.query(
      "UPDATE proposals SET status = 'confirmada', decided_by = $2, decided_at = $3 WHERE id = $1 AND status = 'pendiente' RETURNING id",
      [id, actor.user_id, ahora],
    )
    if (marcada.length === 0) throw new ErrorApi('NOT_FOUND')
    await tx.query(
      `INSERT INTO documents (id, project_id, type, title, body, tags, author_id, revision_id, inherits_project, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true, $9, $9)`,
      [documentId, p.project_id, p.type, title, body, tags, actor.user_id, randomUUID(), ahora],
    )
    for (const s of p.sources) {
      await tx.query("INSERT INTO document_links (from_document_id, to_document_id, type, created_by, created_at) VALUES ($1, $2, 'se_basa_en', $3, $4)", [documentId, s.document_id, actor.user_id, ahora])
    }
    await tx.query('UPDATE proposals SET document_id = $2 WHERE id = $1', [id, documentId])
  })
  return leerDocumento(db, actor, ahora, documentId, false)
}

/** Descarta: no crea nada y sale de la bandeja de todos. */
export async function descartarPropuesta(db: Database, actor: Actor, ahora: Date, id: string): Promise<void> {
  await propuestaDecidible(db, actor, id)
  const filas = await db.query(
    "UPDATE proposals SET status = 'descartada', decided_by = $2, decided_at = $3 WHERE id = $1 AND status = 'pendiente' RETURNING id",
    [id, actor.user_id, ahora],
  )
  if (filas.length === 0) throw new ErrorApi('NOT_FOUND')
}
