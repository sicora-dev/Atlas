// Proyectos, concesiones de proyecto y repositorios vinculados (PETICION 8; D6; D15.3).
// Todo lo que se lista sale de la vista de visibles del módulo de acceso, antes de contar u ordenar.
import { randomUUID } from 'node:crypto'
import { accesoProyecto, paramsVisibles, VISIBLES_SQL, type Actor } from '../acceso/acceso.js'
import { normalizarCorreo } from '../cuentas/cuentas.js'
import { ErrorApi } from './errores.js'
import type { Access, Database, Grant, Permission, Project } from './tipos.js'

interface FilaProyecto {
  id: string
  name: string
  kind: 'personal' | 'project'
  owner_id: string
  owner_name: string
  my_access: Access
  visible_count: number
  updated_at: Date | null
  repositories: string[] | null
}

const SQL_PROYECTOS = `
  WITH vis AS (
    SELECT v.project_id, count(*)::int AS n, max(d.updated_at) AS u
    FROM ${VISIBLES_SQL} v JOIN documents d ON d.id = v.document_id
    GROUP BY v.project_id
  )
  SELECT p.id, p.name, p.kind, p.owner_id, o.display_name AS owner_name,
    CASE WHEN p.owner_id = me.id THEN 'owner' WHEN g.permission IS NOT NULL THEN g.permission ELSE 'documents' END AS my_access,
    coalesce(vis.n, 0) AS visible_count, vis.u AS updated_at,
    CASE WHEN p.owner_id = me.id THEN (SELECT array_agg(r.url ORDER BY r.url) FROM project_repositories r WHERE r.project_id = p.id) END AS repositories
  FROM projects p
  JOIN users o ON o.id = p.owner_id
  JOIN users me ON me.id = $1 AND me.status = 'active'
  LEFT JOIN project_grants g ON g.project_id = p.id AND g.user_id = me.id AND p.kind = 'project'
  LEFT JOIN vis ON vis.project_id = p.id
  WHERE ($2::text[] IS NULL OR p.id = ANY ($2::text[]))
    AND (p.owner_id = me.id OR g.permission IS NOT NULL OR vis.n > 0)`

const aProyecto = (f: FilaProyecto): Project => ({
  project_id: f.id,
  name: f.name,
  kind: f.kind,
  owner_id: f.owner_id,
  owner_name: f.owner_name,
  my_access: f.my_access,
  visible_count: f.visible_count,
  updated_at: f.updated_at ? f.updated_at.toISOString() : null,
  repositories: f.repositories ?? [],
})

/** Personal primero, luego por nombre. Solo proyectos que la cuenta ve (D6b). */
export async function listarProyectos(db: Database, actor: Actor): Promise<Project[]> {
  const filas = await db.query<FilaProyecto>(`${SQL_PROYECTOS} ORDER BY (p.kind = 'personal') DESC, p.name, p.id`, paramsVisibles(actor))
  return filas.map(aProyecto)
}

export async function obtenerProyecto(db: Database, actor: Actor, projectId: string): Promise<Project> {
  const filas = await db.query<FilaProyecto>(`${SQL_PROYECTOS} AND p.id = $3`, [...paramsVisibles(actor), projectId])
  const f = filas[0]
  if (!f) throw new ErrorApi('NOT_FOUND')
  return aProyecto(f)
}

export async function crearProyecto(db: Database, actor: Actor, ahora: Date, nombre: string): Promise<Project> {
  const n = nombre.trim()
  if (n.length < 1 || n.length > 120) throw new ErrorApi('INVALID')
  const id = randomUUID()
  await db.query("INSERT INTO projects (id, name, kind, owner_id, created_at) VALUES ($1, $2, 'project', $3, $4)", [id, n, actor.user_id, ahora])
  return obtenerProyecto(db, actor, id)
}

/** Solo el titular gestiona un proyecto normal. No visible: 404; visible sin ser titular o personal: 403. */
async function exigirTitular(db: Database, actor: Actor, projectId: string): Promise<void> {
  const acceso = await accesoProyecto(db, actor, projectId)
  if (acceso === null) throw new ErrorApi('NOT_FOUND')
  if (acceso !== 'owner') throw new ErrorApi('FORBIDDEN')
  const filas = await db.query<{ kind: string }>('SELECT kind FROM projects WHERE id = $1', [projectId])
  if (filas[0]?.kind !== 'project') throw new ErrorApi('FORBIDDEN')
}

export async function accesosProyecto(db: Database, actor: Actor, projectId: string): Promise<Grant[]> {
  await exigirTitular(db, actor, projectId)
  return db.query<Grant>(
    `SELECT u.id AS user_id, u.display_name, u.email, g.permission, 'proyecto' AS via
     FROM project_grants g JOIN users u ON u.id = g.user_id WHERE g.project_id = $1 ORDER BY u.display_name, u.id`,
    [projectId],
  )
}

export async function darAccesoProyecto(db: Database, actor: Actor, ahora: Date, projectId: string, email: unknown, permiso: Permission): Promise<Grant[]> {
  await exigirTitular(db, actor, projectId)
  const filas = await db.query<{ id: string }>("SELECT id FROM users WHERE email = $1 AND status = 'active' AND id <> $2", [normalizarCorreo(email), actor.user_id])
  const destino = filas[0]
  if (!destino) throw new ErrorApi('INVALID')
  await db.query(
    `INSERT INTO project_grants (project_id, user_id, permission, created_at) VALUES ($1, $2, $3, $4)
     ON CONFLICT (project_id, user_id) DO UPDATE SET permission = EXCLUDED.permission`,
    [projectId, destino.id, permiso, ahora],
  )
  return accesosProyecto(db, actor, projectId)
}

export async function quitarAccesoProyecto(db: Database, actor: Actor, projectId: string, userId: string): Promise<Grant[]> {
  await exigirTitular(db, actor, projectId)
  await db.query('DELETE FROM project_grants WHERE project_id = $1 AND user_id = $2', [projectId, userId])
  return accesosProyecto(db, actor, projectId)
}

/** `git@github.com:Alba/Atlas.git`, `https://user@github.com/alba/atlas` → `github.com/alba/atlas` (D15.3). */
export function normalizarRepositorio(url: string): string {
  let u = url.trim().toLowerCase()
  u = u.replace(/^[a-z+]+:\/\//, '')
  u = u.replace(/^[^@/]+@/, '')
  u = u.replace(/^([^/:]+):(?!\d+\/)/, '$1/')
  u = u.replace(/^([^/:]+):\d+\//, '$1/')
  u = u.replace(/\/+$/, '').replace(/\.git$/, '').replace(/\/+$/, '') // también `.git/` (revisión B2, m2)
  if (!/^[a-z0-9.-]+\/[^\s]+$/.test(u) || u.length > 300) throw new ErrorApi('INVALID')
  return u
}

export async function vincularRepositorio(db: Database, actor: Actor, ahora: Date, projectId: string, url: string): Promise<Project> {
  await exigirTitular(db, actor, projectId)
  await db.query('INSERT INTO project_repositories (project_id, url, created_at) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [projectId, normalizarRepositorio(url), ahora])
  return obtenerProyecto(db, actor, projectId)
}

export async function quitarRepositorio(db: Database, actor: Actor, projectId: string, url: string): Promise<Project> {
  await exigirTitular(db, actor, projectId)
  await db.query('DELETE FROM project_repositories WHERE project_id = $1 AND url = $2', [projectId, normalizarRepositorio(url)])
  return obtenerProyecto(db, actor, projectId)
}
