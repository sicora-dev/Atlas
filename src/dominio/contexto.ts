// Contexto para el agente (D8, D15, D16; PLAN-V1 §5.2 y §6). Lo que devuelve `context_get`:
// - pinned: lo fijado del proyecto (activación de la persona, fecha), hasta 5;
// - stable: hechos, decisiones, guías y conceptos no fijados; con objetivo, los que da la búsqueda híbrida con ese
//   objetivo; sin objetivo, por activación y fecha; hasta 5;
// - episodes: los 5 últimos episodios no fijados;
// - neighbors: difusión de un salto desde las 3 primeras semillas de pinned + stable + episodes (PLAN-V1 §6), hasta 3;
// - recent_trail: las 5 últimas peticiones de la propia cuenta en sesiones de ese proyecto, de la más antigua a la última.
// Todo sale de la vista de visibles de la persona y del alcance de su clave.
import { accesoProyecto, paramsVisibles, VISIBLES_SQL, type Actor } from '../acceso/acceso.js'
import { buscar, type ListaSignificado } from './busqueda.js'
import { ACTIVACION_SQL } from './documentos.js'
import { ErrorApi } from './errores.js'
import type { ContextItem, Database, DocType, LinkType, McpTools } from './tipos.js'

export const MAX_POR_GRUPO = 5
export const MAX_VECINOS = 3
export const SEMILLAS = 3
export const ORDEN_ENLACE: LinkType[] = ['depende_de', 'parte_de', 'se_basa_en', 'sustituye', 'contradice', 'relaciona']
const ESTABLES: DocType[] = ['hecho', 'decision', 'guia', 'concepto']

type Contexto = McpTools['context_get']['out']
interface Fila {
  id: string
  project_id: string
  type: DocType
  title: string
  body: string
}

const item = (f: Fila, reason?: string): ContextItem => ({
  document_id: f.id, project_id: f.project_id, type: f.type, title: f.title, snippet: f.body.slice(0, 400), ...(reason ? { reason } : {}),
})

// $1 cuenta, $2 alcance, $3 ahora, $4 proyecto.
const SQL_PROYECTO = `SELECT d.id, d.project_id, d.type, d.title, d.body
  FROM ${VISIBLES_SQL} v JOIN documents d ON d.id = v.document_id
  WHERE d.project_id = $4 AND $3::timestamptz IS NOT NULL`

export async function contexto(db: Database, actor: Actor, ahora: Date, projectId: string, goal?: string, significado?: ListaSignificado): Promise<Contexto> {
  if ((await accesoProyecto(db, actor, projectId)) === null) throw new ErrorApi('NOT_FOUND')
  const base = [...paramsVisibles(actor), ahora, projectId]
  const pinned = await db.query<Fila>(`${SQL_PROYECTO} AND d.pinned ORDER BY ${ACTIVACION_SQL} DESC NULLS LAST, d.updated_at DESC, d.id LIMIT ${MAX_POR_GRUPO}`, base)

  let stable: Fila[]
  const q = (goal ?? '').trim()
  if (q === '') {
    stable = await db.query<Fila>(
      `${SQL_PROYECTO} AND NOT d.pinned AND d.type = ANY ($5::text[]) ORDER BY ${ACTIVACION_SQL} DESC NULLS LAST, d.updated_at DESC, d.id LIMIT ${MAX_POR_GRUPO}`,
      [...base, ESTABLES],
    )
  } else {
    const r = await buscar(db, actor, ahora, { q, project_ids: [projectId], types: ESTABLES, limit: 50 }, significado)
    const ids = r.results.filter((x) => !x.pinned).slice(0, MAX_POR_GRUPO).map((x) => x.document.document_id)
    const filas = ids.length === 0 ? [] : await db.query<Fila>(`${SQL_PROYECTO} AND d.id = ANY ($5::text[])`, [...base, ids])
    stable = ids.flatMap((id) => filas.find((f) => f.id === id) ?? [])
  }
  const episodes = await db.query<Fila>(`${SQL_PROYECTO} AND NOT d.pinned AND d.type = 'episodio' ORDER BY d.updated_at DESC, d.id LIMIT ${MAX_POR_GRUPO}`, base)

  // Vecinos: un salto por enlaces con los dos extremos visibles; cada par (semilla, vecino) suma 1/(60 + rango).
  const incluidos = new Set([...pinned, ...stable, ...episodes].map((f) => f.id))
  const semillas = [...pinned, ...stable, ...episodes].slice(0, SEMILLAS)
  const enlaces =
    semillas.length === 0
      ? []
      : await db.query<{ semilla: string; vecino: string; type: LinkType }>(
          `SELECT CASE WHEN l.from_document_id = ANY ($3::text[]) THEN l.from_document_id ELSE l.to_document_id END AS semilla,
                  CASE WHEN l.from_document_id = ANY ($3::text[]) THEN l.to_document_id ELSE l.from_document_id END AS vecino, l.type
           FROM document_links l
           WHERE (l.from_document_id = ANY ($3::text[]) OR l.to_document_id = ANY ($3::text[]))
             AND l.from_document_id IN (SELECT v.document_id FROM ${VISIBLES_SQL} v)
             AND l.to_document_id IN (SELECT v.document_id FROM ${VISIBLES_SQL} v)`,
          [...paramsVisibles(actor), semillas.map((s) => s.id)],
        )
  const rango = new Map(semillas.map((s, i) => [s.id, i + 1]))
  const pares = new Map<string, { semilla: string; vecino: string; type: LinkType }>()
  for (const e of enlaces) {
    if (incluidos.has(e.vecino)) continue
    const clave = `${e.semilla} ${e.vecino}`
    const antes = pares.get(clave)
    if (!antes || ORDEN_ENLACE.indexOf(e.type) < ORDEN_ENLACE.indexOf(antes.type)) pares.set(clave, e)
  }
  const puntos = new Map<string, { suma: number; rango: number; semilla: string; type: LinkType }>()
  for (const p of pares.values()) {
    const r = rango.get(p.semilla) ?? SEMILLAS
    const actual = puntos.get(p.vecino)
    const suma = (actual?.suma ?? 0) + 1 / (60 + r)
    const mejor = !actual || r < actual.rango || (r === actual.rango && ORDEN_ENLACE.indexOf(p.type) < ORDEN_ENLACE.indexOf(actual.type))
    puntos.set(p.vecino, mejor ? { suma, rango: r, semilla: p.semilla, type: p.type } : { ...actual, suma })
  }
  const elegidos = [...puntos.entries()]
    .sort(([ia, a], [ib, b]) => b.suma - a.suma || ORDEN_ENLACE.indexOf(a.type) - ORDEN_ENLACE.indexOf(b.type) || ia.localeCompare(ib))
    .slice(0, MAX_VECINOS)
  const filasVecinos =
    elegidos.length === 0
      ? []
      : await db.query<Fila>(
          `SELECT d.id, d.project_id, d.type, d.title, d.body FROM ${VISIBLES_SQL} v JOIN documents d ON d.id = v.document_id WHERE d.id = ANY ($3::text[])`,
          [...paramsVisibles(actor), elegidos.map(([id]) => id)],
        )
  const titulo = new Map(semillas.map((s) => [s.id, s.title]))
  const neighbors = elegidos.flatMap(([id, p]) => {
    const f = filasVecinos.find((x) => x.id === id)
    return f ? [item(f, `enlazado con "${titulo.get(p.semilla)}" (${p.type})`)] : []
  })

  const rastro = await db.query<{ text: string }>(
    `SELECT t.text FROM session_trail t JOIN agent_sessions s ON s.id = t.session_id
     WHERE t.user_id = $1 AND s.project_id = $2 ORDER BY t.created_at DESC, t.id DESC LIMIT 5`,
    [actor.user_id, projectId],
  )
  return {
    project_id: projectId,
    pinned: pinned.map((f) => item(f)),
    stable: stable.map((f) => item(f)),
    episodes: episodes.map((f) => item(f)),
    neighbors,
    recent_trail: rastro.map((r) => r.text).reverse(),
  }
}
