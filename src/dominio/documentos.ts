// Documentos con revisión (PETICION 4 y 6; D1, D6, D8): crear, leer (cuenta como uso), editar con la revisión
// vigente, fijar, publicar, herencia del proyecto, usos y concesiones de documento. Todo pasa por el módulo de acceso.
import { randomUUID } from 'node:crypto'
import { accesoProyecto, clavePermiteEscribir, paramsVisibles, permisoDocumento, puedeCrearEn, VISIBLES_SQL, type Actor } from '../acceso/acceso.js'
import { normalizarCorreo } from '../cuentas/cuentas.js'
import { ErrorApi } from './errores.js'
import { quitarPrivado } from './limpieza.js'
import type { Database, DocLink, DocType, Document, DocumentChanges, DocumentRef, DocumentSummary, Grant, NewDocument, Permission } from './tipos.js'

export const TIPOS: DocType[] = ['episodio', 'nota', 'hecho', 'decision', 'guia', 'concepto']

/** Activación de base de ACT-R para el actor ($1) a la hora $3: ln(Σ t^-0,5), t en segundos (PLAN-V1 §6). Es el único
 *  punto donde se lee y sale ya como número (`float8`): con `numeric`, el driver `pg` la daba como texto (revisión F1-F14, m4). */
export const ACTIVACION_SQL = `(SELECT ln(sum(power(greatest(extract(epoch from ($3::timestamptz - u.used_at)), 1), -0.5)))::float8
  FROM document_uses u WHERE u.user_id = $1 AND u.document_id = d.id)`

const sinPrivado = (v: unknown): unknown => (typeof v === 'string' ? quitarPrivado(v) : v)
function texto(v: unknown, min: number, max: number): string {
  if (typeof v !== 'string' || v.length < min || v.length > max) throw new ErrorApi('INVALID')
  return v
}
export function normalizarEtiquetas(v: unknown): string[] {
  if (v === undefined) return []
  if (!Array.isArray(v) || v.length > 20) throw new ErrorApi('INVALID')
  const fuera = v.map((t) => (typeof t === 'string' ? quitarPrivado(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase() : ''))
  if (fuera.some((t) => t.length < 1 || t.length > 40)) throw new ErrorApi('INVALID')
  return [...new Set(fuera)]
}

interface Fila {
  id: string
  project_id: string
  type: DocType
  title: string
  body: string
  tags: string[]
  author_id: string
  author_name: string
  revision_id: string
  inherits_project: boolean
  is_public: boolean
  pinned: boolean
  created_at: Date
  updated_at: Date
  indexed: boolean
  project_name: string
  project_kind: 'personal' | 'project'
  owner_id: string
  can_write: boolean
}

/** Enlaces con los dos extremos visibles (D6d), vistos desde `documentId`. */
export async function enlacesVisibles(db: Database, actor: Actor, documentId: string): Promise<DocLink[]> {
  const filas = await db.query<{ from_document_id: string; to_document_id: string; type: DocLink['type']; other_id: string; project_id: string; project_name: string; other_type: DocType; title: string }>(
    `SELECT l.from_document_id, l.to_document_id, l.type, o.id AS other_id, o.project_id, p.name AS project_name, o.type AS other_type, o.title
     FROM document_links l
     JOIN documents o ON o.id = CASE WHEN l.from_document_id = $3 THEN l.to_document_id ELSE l.from_document_id END
     JOIN projects p ON p.id = o.project_id
     WHERE (l.from_document_id = $3 OR l.to_document_id = $3)
       AND l.from_document_id IN (SELECT v.document_id FROM ${VISIBLES_SQL} v)
       AND l.to_document_id IN (SELECT v.document_id FROM ${VISIBLES_SQL} v)
     ORDER BY l.type, o.title, o.id`,
    [...paramsVisibles(actor), documentId],
  )
  return filas.map((f) => ({
    from_document_id: f.from_document_id,
    to_document_id: f.to_document_id,
    type: f.type,
    direction: f.from_document_id === documentId ? 'out' : 'in',
    other: { document_id: f.other_id, project_id: f.project_id, project_name: f.project_name, type: f.other_type, title: f.title },
  }))
}

/** Lee un documento visible. Si no se ve, NOT_FOUND igual que si no existiera (D6c). `uso` = cuenta como uso (D8). */
export async function leerDocumento(db: Database, actor: Actor, ahora: Date, documentId: string, uso: boolean): Promise<Document> {
  const filas = await db.query<Fila>(
    `SELECT d.id, d.project_id, d.type, d.title, d.body, d.tags, d.author_id, a.display_name AS author_name, d.revision_id,
            d.inherits_project, d.is_public, d.pinned, d.created_at, d.updated_at,
            (d.embedding IS NOT NULL AND d.embedding_revision_id = d.revision_id) AS indexed,
            p.name AS project_name, p.kind AS project_kind, p.owner_id, v.can_write
     FROM ${VISIBLES_SQL} v JOIN documents d ON d.id = v.document_id JOIN projects p ON p.id = d.project_id JOIN users a ON a.id = d.author_id
     WHERE d.id = $3`,
    [...paramsVisibles(actor), documentId],
  )
  const f = filas[0]
  if (!f) throw new ErrorApi('NOT_FOUND')
  if (uso) await db.query('INSERT INTO document_uses (user_id, document_id, used_at) VALUES ($1, $2, $3)', [actor.user_id, documentId, ahora])
  const links = await enlacesVisibles(db, actor, documentId)
  const sources: DocumentRef[] = links.filter((l) => l.type === 'se_basa_en' && l.direction === 'out').map((l) => l.other)
  return {
    document_id: f.id, project_id: f.project_id, type: f.type, title: f.title, body: f.body, tags: f.tags, pinned: f.pinned,
    is_public: f.is_public, updated_at: f.updated_at.toISOString(), created_at: f.created_at.toISOString(), author_id: f.author_id,
    author_name: f.author_name, revision_id: f.revision_id, inherits_project: f.inherits_project,
    can_write: f.can_write && clavePermiteEscribir(actor), is_owner: f.owner_id === actor.user_id, project_kind: f.project_kind,
    project_name: f.project_name, links, sources, indexed: f.indexed,
  }
}

export async function crearDocumento(db: Database, actor: Actor, ahora: Date, d: NewDocument, inheritsProject = true): Promise<Document> {
  if (!clavePermiteEscribir(actor)) throw new ErrorApi('FORBIDDEN')
  if (!TIPOS.includes(d.type)) throw new ErrorApi('INVALID')
  // Lo marcado <private> no se guarda nunca, tampoco desde la web; lo demás, tal cual lo escribe la persona (encargo B3, 4).
  const title = texto(sinPrivado(d.title), 1, 200)
  const body = texto(sinPrivado(d.body), 0, 100000)
  const tags = normalizarEtiquetas(d.tags)
  const puede = await puedeCrearEn(db, actor, String(d.project_id))
  if (puede === 'none') throw new ErrorApi('NOT_FOUND')
  if (puede === 'read') throw new ErrorApi('FORBIDDEN')
  const id = randomUUID()
  await db.query(
    `INSERT INTO documents (id, project_id, type, title, body, tags, author_id, revision_id, inherits_project, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10)`,
    [id, d.project_id, d.type, title, body, tags, actor.user_id, randomUUID(), inheritsProject, ahora],
  )
  return leerDocumento(db, actor, ahora, id, false)
}

/** Edita título, texto o etiquetas sobre la revisión vigente; si otra edición llegó antes, CONFLICT. */
export async function actualizarDocumento(db: Database, actor: Actor, ahora: Date, documentId: string, revisionId: string, c: DocumentChanges): Promise<Document> {
  if (!clavePermiteEscribir(actor)) throw new ErrorApi('FORBIDDEN')
  const permiso = await permisoDocumento(db, actor, documentId)
  if (permiso === 'none') throw new ErrorApi('NOT_FOUND')
  if (permiso === 'read') throw new ErrorApi('FORBIDDEN')
  if (c.title === undefined && c.body === undefined && c.tags === undefined) throw new ErrorApi('INVALID')
  const title = c.title === undefined ? null : texto(sinPrivado(c.title), 1, 200)
  const body = c.body === undefined ? null : texto(sinPrivado(c.body), 0, 100000)
  const tags = c.tags === undefined ? null : normalizarEtiquetas(c.tags)
  const filas = await db.query(
    `UPDATE documents SET title = coalesce($3, title), body = coalesce($4, body), tags = coalesce($5::text[], tags), revision_id = $6, updated_at = $7
     WHERE id = $1 AND revision_id = $2 RETURNING id`,
    [documentId, revisionId, title, body, tags, randomUUID(), ahora],
  )
  if (filas.length === 0) throw new ErrorApi('CONFLICT')
  return leerDocumento(db, actor, ahora, documentId, false)
}

/** Fijar, publicar o heredar: solo el titular del proyecto; publicar y heredar nunca en un personal (D6f). */
export async function cambiarAjuste(db: Database, actor: Actor, ahora: Date, documentId: string, campo: 'pinned' | 'is_public' | 'inherits_project', valor: boolean): Promise<Document> {
  const doc = await leerDocumento(db, actor, ahora, documentId, false)
  if (!doc.is_owner || !clavePermiteEscribir(actor)) throw new ErrorApi('FORBIDDEN')
  if (campo !== 'pinned' && doc.project_kind === 'personal') throw new ErrorApi('FORBIDDEN')
  await db.query(`UPDATE documents SET ${campo} = $2 WHERE id = $1`, [documentId, valor])
  return leerDocumento(db, actor, ahora, documentId, false)
}

export async function marcarUso(db: Database, actor: Actor, ahora: Date, documentId: string): Promise<void> {
  if ((await permisoDocumento(db, actor, documentId)) === 'none') throw new ErrorApi('NOT_FOUND')
  await db.query('INSERT INTO document_uses (user_id, document_id, used_at) VALUES ($1, $2, $3)', [actor.user_id, documentId, ahora])
}

/** Documentos visibles de un proyecto: fijados, más activos para el actor, más recientes (D8). */
export async function listarDocumentosProyecto(db: Database, actor: Actor, ahora: Date, projectId: string, tipos?: DocType[]): Promise<DocumentSummary[]> {
  if ((await accesoProyecto(db, actor, projectId)) === null) throw new ErrorApi('NOT_FOUND')
  const filas = await db.query<{ id: string; project_id: string; type: DocType; title: string; tags: string[]; pinned: boolean; is_public: boolean; updated_at: Date }>(
    `SELECT d.id, d.project_id, d.type, d.title, d.tags, d.pinned, d.is_public, d.updated_at
     FROM ${VISIBLES_SQL} v JOIN documents d ON d.id = v.document_id
     WHERE d.project_id = $4 AND ($5::text[] IS NULL OR d.type = ANY ($5::text[]))
     ORDER BY d.pinned DESC, ${ACTIVACION_SQL} DESC NULLS LAST, d.updated_at DESC, d.id`,
    [...paramsVisibles(actor), ahora, projectId, tipos && tipos.length > 0 ? tipos : null],
  )
  return filas.map((f) => ({ document_id: f.id, project_id: f.project_id, type: f.type, title: f.title, tags: f.tags, pinned: f.pinned, is_public: f.is_public, updated_at: f.updated_at.toISOString() }))
}

async function exigirTitularDocumento(db: Database, actor: Actor, ahora: Date, documentId: string): Promise<void> {
  const doc = await leerDocumento(db, actor, ahora, documentId, false)
  if (!doc.is_owner || doc.project_kind === 'personal') throw new ErrorApi('FORBIDDEN')
}

export async function accesosDocumento(db: Database, actor: Actor, ahora: Date, documentId: string): Promise<Grant[]> {
  await exigirTitularDocumento(db, actor, ahora, documentId)
  return db.query<Grant>(
    `SELECT u.id AS user_id, u.display_name, u.email, g.permission, 'directo' AS via
     FROM document_grants g JOIN users u ON u.id = g.user_id WHERE g.document_id = $1 ORDER BY u.display_name, u.id`,
    [documentId],
  )
}

export async function darAccesoDocumento(db: Database, actor: Actor, ahora: Date, documentId: string, email: unknown, permiso: Permission): Promise<Grant[]> {
  await exigirTitularDocumento(db, actor, ahora, documentId)
  const destino = (await db.query<{ id: string }>("SELECT id FROM users WHERE email = $1 AND status = 'active' AND id <> $2", [normalizarCorreo(email), actor.user_id]))[0]
  if (!destino) throw new ErrorApi('INVALID')
  await db.query(
    `INSERT INTO document_grants (document_id, user_id, permission, created_at) VALUES ($1, $2, $3, $4)
     ON CONFLICT (document_id, user_id) DO UPDATE SET permission = EXCLUDED.permission`,
    [documentId, destino.id, permiso, ahora],
  )
  return accesosDocumento(db, actor, ahora, documentId)
}

export async function quitarAccesoDocumento(db: Database, actor: Actor, ahora: Date, documentId: string, userId: string): Promise<Grant[]> {
  await exigirTitularDocumento(db, actor, ahora, documentId)
  await db.query('DELETE FROM document_grants WHERE document_id = $1 AND user_id = $2', [documentId, userId])
  return accesosDocumento(db, actor, ahora, documentId)
}
