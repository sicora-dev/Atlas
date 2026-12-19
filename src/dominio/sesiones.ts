// Sesiones de agente (D15.3, D16): a qué proyecto pertenece un repositorio, sesión con su proyecto de guardado,
// episodios por tema (se actualizan, no se duplican), rastro privado de peticiones y cierre con el resumen.
// Lo que viene del agente pasa por `limpiar`: fuera lo marcado <private> y las claves (D16.2a).
import { randomUUID } from 'node:crypto'
import { accesoProyecto, clavePermiteEscribir, paramsVisibles, puedeCrearEn, VISIBLES_SQL, type Actor } from '../acceso/acceso.js'
import { actualizarDocumento, crearDocumento } from './documentos.js'
import { ErrorApi } from './errores.js'
import { limpiar, limpiarEtiquetas } from './limpieza.js'
import { normalizarRepositorio } from './proyectos.js'
import type { Access, Database, DocType, McpTools } from './tipos.js'

export const MAX_RASTRO = 4000
/** Sin actividad del cliente durante este tiempo, el servidor cierra la sesión (B4; prueba real, F3). */
export const INACTIVIDAD_MS = 4 * 60 * 60 * 1000
const ORDEN_ACCESO: Access[] = ['owner', 'write', 'read', 'documents']

/** Bloqueo de los episodios (revisión B2, I1): `pg_advisory_xact_lock(7316002, hashtext('<sesión>/<tema>'))`, primera
 *  sentencia de la transacción de `guardarPorTema`. La segunda llamada con el mismo tema espera y después actualiza.
 *  No se usa `INSERT … ON CONFLICT`: el documento se crea antes que la fila de `session_episodes` y no se desharía. */
export const SQL_BLOQUEO_EPISODIO = 'SELECT pg_advisory_xact_lock(7316002, hashtext($1))'

/** La misma base, pero cada consulta va por la transacción `tx` (y una transacción dentro se queda en `tx`). */
function porTransaccion(db: Database, tx: Pick<Database, 'query'>): Database {
  return {
    ...db,
    query: <Row = Record<string, unknown>>(sql: string, params?: unknown[]) => tx.query<Row>(sql, params),
    transaction: <T>(fn: (t: Pick<Database, 'query'>) => Promise<T>) => fn(tx),
  }
}

// limpiar vive en limpieza.ts (B3b); se reexporta porque las pruebas la importan de aquí.
export { limpiar }

async function personalEnAlcance(db: Database, actor: Actor): Promise<{ id: string; name: string } | null> {
  const filas = await db.query<{ id: string; name: string }>(
    "SELECT id, name FROM projects WHERE owner_id = $1 AND kind = 'personal' AND ($2::text[] IS NULL OR id = ANY ($2::text[]))",
    paramsVisibles(actor),
  )
  return filas[0] ?? null
}

/** project_resolve: el proyecto visible con ese repositorio (titular, escritura, lectura, sueltos; luego id); si no, el personal. */
export async function resolverProyecto(db: Database, actor: Actor, repoUrl: string): Promise<McpTools['project_resolve']['out']> {
  const url = normalizarRepositorio(repoUrl)
  const candidatos = await db.query<{ id: string; name: string }>(
    'SELECT p.id, p.name FROM project_repositories r JOIN projects p ON p.id = r.project_id WHERE r.url = $1 ORDER BY p.id',
    [url],
  )
  let mejor: { id: string; name: string; orden: number } | null = null
  for (const c of candidatos) {
    // Un proyecto que no se ve responde igual que un repositorio sin vincular (PLAN-V1 §5.3).
    const acceso = await accesoProyecto(db, actor, c.id)
    if (acceso === null) continue
    const orden = ORDEN_ACCESO.indexOf(acceso)
    if (!mejor || orden < mejor.orden) mejor = { ...c, orden }
  }
  if (mejor) return { project_id: mejor.id, name: mejor.name, via: 'repositorio' }
  const personal = await personalEnAlcance(db, actor)
  return personal ? { project_id: personal.id, name: personal.name, via: 'personal' } : { project_id: null, name: null, via: 'ninguno' }
}

interface Sesion {
  id: string
  client: string
  project_id: string | null
  save_project_id: string | null
}

async function sesionPropia(db: Database, actor: Actor, sessionId: string): Promise<Sesion> {
  if (!clavePermiteEscribir(actor)) throw new ErrorApi('FORBIDDEN')
  const filas = await db.query<Sesion>('SELECT id, client, project_id, save_project_id FROM agent_sessions WHERE id = $1 AND user_id = $2', [sessionId, actor.user_id])
  const s = filas[0]
  if (!s) throw new ErrorApi('NOT_FOUND')
  return s
}

/** session_start: guarda en el proyecto del repositorio si la cuenta y la clave escriben en él; si no, en el personal. */
export async function iniciarSesion(db: Database, actor: Actor, ahora: Date, d: { client: string; repo_url?: string }): Promise<McpTools['session_start']['out']> {
  if (!clavePermiteEscribir(actor)) throw new ErrorApi('FORBIDDEN')
  const cliente = typeof d.client === 'string' ? d.client.trim() : ''
  if (cliente.length < 1 || cliente.length > 40) throw new ErrorApi('INVALID')
  const repo = d.repo_url ? normalizarRepositorio(d.repo_url) : null
  const proyecto = repo ? (await resolverProyecto(db, actor, repo)).project_id : ((await personalEnAlcance(db, actor))?.id ?? null)
  let guardar: string | null = null
  if (proyecto && (await puedeCrearEn(db, actor, proyecto)) === 'write') guardar = proyecto
  else guardar = (await personalEnAlcance(db, actor))?.id ?? null
  const id = randomUUID()
  await db.query(
    'INSERT INTO agent_sessions (id, user_id, key_id, client, repo_url, project_id, save_project_id, started_at, last_activity_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8)',
    [id, actor.user_id, actor.key_id, cliente, repo, proyecto, guardar, ahora],
  )
  return { session_id: id, project_id: proyecto, save_project_id: guardar }
}

async function guardarPorTema(db: Database, actor: Actor, ahora: Date, s: Sesion, tema: string, titulo: string, cuerpo: string, tags?: string[]) {
  if (!s.save_project_id) throw new ErrorApi('FORBIDDEN')
  const topic = tema.trim()
  if (topic.length < 1 || topic.length > 80) throw new ErrorApi('INVALID')
  const title = limpiar(titulo)
  const body = limpiar(cuerpo)
  const etiquetas = limpiarEtiquetas(tags)
  const proyecto = s.save_project_id
  return db.transaction(async (tx) => {
    await tx.query(SQL_BLOQUEO_EPISODIO, [`${s.id}/${topic}`])
    const base = porTransaccion(db, tx)
    const previo = await base.query<{ document_id: string; revision_id: string }>(
      'SELECT e.document_id, d.revision_id FROM session_episodes e JOIN documents d ON d.id = e.document_id WHERE e.session_id = $1 AND e.topic = $2',
      [s.id, topic],
    )
    const p = previo[0]
    if (p) {
      const d = await actualizarDocumento(base, actor, ahora, p.document_id, p.revision_id, { title, body, ...(etiquetas ? { tags: etiquetas } : {}) })
      return { document_id: d.document_id, revision_id: d.revision_id, created: false }
    }
    const tipo: DocType = 'episodio'
    const d = await crearDocumento(base, actor, ahora, { project_id: proyecto, type: tipo, title, body, tags: etiquetas })
    await base.query('INSERT INTO session_episodes (session_id, topic, document_id) VALUES ($1, $2, $3)', [s.id, topic, d.document_id])
    return { document_id: d.document_id, revision_id: d.revision_id, created: true }
  })
}

/** Actividad del cliente en su sesión (B4): apunta la hora y, si el servidor la cerró por inactividad, la reabre. Sigue
 *  siendo la misma sesión (el gancho y el plugin guardan su session_id): ni error ni otra sesión. Una sesión que cerró su
 *  cliente con session_end no se reabre. */
async function actividad(db: Database, id: string, ahora: Date): Promise<void> {
  await db.query(
    `UPDATE agent_sessions SET last_activity_at = greatest(coalesce(last_activity_at, started_at), $2::timestamptz),
       ended_at = CASE WHEN end_reason = 'inactividad' THEN NULL ELSE ended_at END,
       end_reason = CASE WHEN end_reason = 'inactividad' THEN NULL ELSE end_reason END
     WHERE id = $1`,
    [id, ahora],
  )
}

export async function guardarEpisodio(
  db: Database,
  actor: Actor,
  ahora: Date,
  d: McpTools['episode_save']['in'],
): Promise<McpTools['episode_save']['out']> {
  const s = await sesionPropia(db, actor, d.session_id)
  await actividad(db, s.id, ahora)
  return guardarPorTema(db, actor, ahora, s, d.topic, d.title, d.body, d.tags)
}

/** trail_add: rastro privado; solo lo lee su autor (context_get.recent_trail y la web), nunca entra en búsqueda ni grafo. */
export async function anotarRastro(db: Database, actor: Actor, ahora: Date, d: McpTools['trail_add']['in']): Promise<McpTools['trail_add']['out']> {
  const s = await sesionPropia(db, actor, d.session_id)
  await actividad(db, s.id, ahora)
  await alRastro(db, actor, ahora, s, String(d.text ?? ''))
  return { recorded: true }
}

async function alRastro(db: Database, actor: Actor, ahora: Date, s: Sesion, crudo: string): Promise<void> {
  const texto = limpiar(crudo).slice(0, MAX_RASTRO)
  if (texto.length > 0) await db.query('INSERT INTO session_trail (session_id, user_id, text, created_at) VALUES ($1, $2, $3, $4)', [s.id, actor.user_id, texto, ahora])
}

/** session_end: cierra la sesión. El resumen lo arma el gancho o el plugin con lo último de la conversación y puede citar
 *  lo privado de su autor: va a su rastro privado, nunca a un proyecto (revisión B2, G1). Al proyecto solo llega lo que el
 *  agente guarda a propósito con episode_save. */
export async function cerrarSesion(db: Database, actor: Actor, ahora: Date, d: McpTools['session_end']['in']): Promise<McpTools['session_end']['out']> {
  const s = await sesionPropia(db, actor, d.session_id)
  await alRastro(db, actor, ahora, s, String(d.summary ?? ''))
  // La cierra su cliente: también si el servidor ya la había cerrado por inactividad (entonces vale la hora de ahora).
  await db.query(
    `UPDATE agent_sessions SET last_activity_at = greatest(coalesce(last_activity_at, started_at), $2::timestamptz),
       ended_at = CASE WHEN ended_at IS NULL OR end_reason = 'inactividad' THEN $2::timestamptz ELSE ended_at END,
       end_reason = CASE WHEN ended_at IS NULL OR end_reason = 'inactividad' THEN 'cliente' ELSE end_reason END
     WHERE id = $1`,
    [s.id, ahora],
  )
  return { document_id: null }
}

/** Cierra las sesiones sin actividad desde hace INACTIVIDAD_MS (B4): ended_at = su última actividad y end_reason
 *  'inactividad', sin resumen y sin tocar ningún proyecto. La llama el servidor cada minuto. Devuelve cuántas cerró. */
export async function cerrarSesionesInactivas(db: Database, ahora: Date): Promise<number> {
  const filas = await db.query<{ id: string }>(
    `UPDATE agent_sessions SET ended_at = coalesce(last_activity_at, started_at), end_reason = 'inactividad'
     WHERE ended_at IS NULL AND coalesce(last_activity_at, started_at) <= $1 RETURNING id`,
    [new Date(ahora.getTime() - INACTIVIDAD_MS)],
  )
  return filas.length
}

/** Sesión para la web (web/src/api/tipos.ts → AgentSession): solo las de la propia cuenta, con sus episodios visibles. */
export interface SesionAgente {
  session_id: string
  key_name: string
  client: string
  project_id: string | null
  project_name: string | null
  /** true solo si la sesión era de un proyecto que la cuenta ya no ve (entonces project_id y project_name van a null). */
  project_lost: boolean
  started_at: string
  ended_at: string | null
  /** B4: quién la cerró: 'cliente' (session_end), 'inactividad' (el servidor, tras 4 horas sin actividad) o null (abierta). */
  end_reason: 'cliente' | 'inactividad' | null
  prompts: { at: string; text: string }[]
  episodes: { document_id: string; project_id: string; project_name: string; type: DocType; title: string }[]
}

export async function listarSesiones(db: Database, actor: Actor): Promise<SesionAgente[]> {
  const sesiones = await db.query<{
    id: string; key_name: string; client: string; project_id: string | null; project_name: string | null; started_at: Date; ended_at: Date | null
    end_reason: 'cliente' | 'inactividad' | null
  }>(
    `SELECT s.id, k.name AS key_name, s.client, s.project_id, p.name AS project_name, s.started_at, s.ended_at, s.end_reason
     FROM agent_sessions s JOIN mcp_keys k ON k.id = s.key_id LEFT JOIN projects p ON p.id = s.project_id
     WHERE s.user_id = $1 ORDER BY s.started_at DESC, s.id LIMIT 50`,
    [actor.user_id],
  )
  const ids = sesiones.map((s) => s.id)
  // El nombre de un proyecto solo sale si la cuenta todavía lo ve (revisión B2, I4); si no, los dos a null.
  const veo = new Map<string, boolean>()
  for (const s of sesiones) {
    if (s.project_id && !veo.has(s.project_id)) veo.set(s.project_id, (await accesoProyecto(db, { ...actor, scope: null }, s.project_id)) !== null)
  }
  const rastro = await db.query<{ session_id: string; text: string; created_at: Date }>(
    'SELECT session_id, text, created_at FROM session_trail WHERE user_id = $1 AND session_id = ANY ($2::text[]) ORDER BY created_at, id',
    [actor.user_id, ids],
  )
  const episodios = await db.query<{ session_id: string; document_id: string; project_id: string; project_name: string; type: DocType; title: string }>(
    `SELECT e.session_id, d.id AS document_id, d.project_id, p.name AS project_name, d.type, d.title
     FROM session_episodes e JOIN ${VISIBLES_SQL} v ON v.document_id = e.document_id JOIN documents d ON d.id = e.document_id JOIN projects p ON p.id = d.project_id
     WHERE e.session_id = ANY ($3::text[]) ORDER BY d.created_at, d.id`,
    [...paramsVisibles({ ...actor, scope: null }), ids],
  )
  return sesiones.map((s) => ({
    session_id: s.id, key_name: s.key_name, client: s.client,
    project_id: s.project_id && veo.get(s.project_id) ? s.project_id : null,
    project_name: s.project_id && veo.get(s.project_id) ? s.project_name : null,
    project_lost: s.project_id !== null && !veo.get(s.project_id),
    started_at: s.started_at.toISOString(), ended_at: s.ended_at ? s.ended_at.toISOString() : null, end_reason: s.end_reason,
    prompts: rastro.filter((r) => r.session_id === s.id).map((r) => ({ at: r.created_at.toISOString(), text: r.text })),
    episodes: episodios.filter((e) => e.session_id === s.id).map(({ session_id: _s, ...ref }) => ref),
  }))
}
