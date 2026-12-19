// Módulo único de acceso (D6). Toda lectura y escritura de conocimiento pregunta aquí, en la base, en cada
// llamada: nunca se fía de la cookie ni de la clave. La regla de «qué se ve» vive en una sola función SQL,
// cb_visible_documents (migración 001_v1), que todas las consultas usan ANTES de ordenar, limitar o contar.
import { huellaSecreto } from '../cuentas/secretos.js'
import type { Access, Database, Permission } from '../dominio/tipos.js'

/** Quién llama. Web: scope = null y key_permission = null. MCP: los proyectos y el permiso de su clave. */
export interface Actor {
  user_id: string
  role: 'admin' | 'member'
  scope: string[] | null
  key_permission: Permission | null
  key_id: string | null
}

/** Fragmento SQL de la vista de visibles: úsalo con los parámetros de paramsVisibles en $1 y $2. */
export const VISIBLES_SQL = 'cb_visible_documents($1::text, $2::text[])'

export function paramsVisibles(actor: Actor): [string, string[] | null] {
  return [actor.user_id, actor.scope]
}

/** Actor de una sesión web (cookie cb_sesion). null si no hay sesión, se cerró o la cuenta está inhabilitada. */
export async function actorDeSesion(db: Database, token: string | undefined): Promise<Actor | null> {
  if (!token) return null
  const filas = await db.query<{ id: string; role: 'admin' | 'member' }>(
    `SELECT u.id, u.role FROM web_sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND u.status = 'active'`,
    [huellaSecreto(token)],
  )
  const u = filas[0]
  return u ? { user_id: u.id, role: u.role, scope: null, key_permission: null, key_id: null } : null
}

/** Actor de una clave MCP (cabecera Authorization: Bearer cb_…). null si falta, no existe o está revocada. */
export async function actorDeClave(db: Database, cabecera: string | undefined, ahora: Date): Promise<Actor | null> {
  const m = /^Bearer\s+(cb_[A-Za-z0-9_-]{43})$/.exec(cabecera ?? '')
  if (!m?.[1]) return null
  const filas = await db.query<{ id: string; user_id: string; role: 'admin' | 'member'; permission: Permission; project_ids: string[] }>(
    `SELECT k.id, k.user_id, u.role, k.permission, k.project_ids FROM mcp_keys k JOIN users u ON u.id = k.user_id
     WHERE k.key_hash = $1 AND k.revoked_at IS NULL AND u.status = 'active'`,
    [huellaSecreto(m[1])],
  )
  const k = filas[0]
  if (!k) return null
  await db.query('UPDATE mcp_keys SET last_used_at = $2 WHERE id = $1', [k.id, ahora])
  return { user_id: k.user_id, role: k.role, scope: k.project_ids, key_permission: k.permission, key_id: k.id }
}

/** Una clave de solo lectura no escribe nada; se comprueba antes de mirar si el recurso existe. */
export function clavePermiteEscribir(actor: Actor): boolean {
  return actor.key_permission !== 'read'
}

/** 'none' = ni se lee (responder igual que si no existiera); 'read'; 'write'. */
export async function permisoDocumento(db: Database, actor: Actor, documentId: string): Promise<'none' | Permission> {
  const filas = await db.query<{ can_write: boolean }>(`SELECT v.can_write FROM ${VISIBLES_SQL} v WHERE v.document_id = $3`, [
    ...paramsVisibles(actor),
    documentId,
  ])
  const f = filas[0]
  if (!f) return 'none'
  return f.can_write && clavePermiteEscribir(actor) ? 'write' : 'read'
}

/** Lo que la cuenta puede en un proyecto dentro del alcance de la clave; null si no lo ve (igual que si no existiera).
 *  No mira el permiso de la clave: toda escritura llama antes a clavePermiteEscribir. */
export async function accesoProyecto(db: Database, actor: Actor, projectId: string): Promise<Access | null> {
  const filas = await db.query<{ access: Access | null }>(
    `SELECT CASE
        WHEN p.owner_id = u.id THEN 'owner'
        WHEN g.permission IS NOT NULL THEN g.permission
        WHEN EXISTS (SELECT 1 FROM ${VISIBLES_SQL} v WHERE v.project_id = p.id) THEN 'documents'
      END AS access
     FROM projects p
     JOIN users u ON u.id = $1 AND u.status = 'active'
     LEFT JOIN project_grants g ON g.project_id = p.id AND g.user_id = u.id AND p.kind = 'project'
     WHERE p.id = $3 AND ($2::text[] IS NULL OR p.id = ANY ($2::text[]))`,
    [...paramsVisibles(actor), projectId],
  )
  return filas[0]?.access ?? null
}

/** Crear documentos en un proyecto: titular o concesión de escritura, y clave con escritura. */
export async function puedeCrearEn(db: Database, actor: Actor, projectId: string): Promise<'none' | 'read' | 'write'> {
  const acceso = await accesoProyecto(db, actor, projectId)
  if (acceso === null) return 'none'
  if ((acceso === 'owner' || acceso === 'write') && clavePermiteEscribir(actor)) return 'write'
  return 'read'
}
