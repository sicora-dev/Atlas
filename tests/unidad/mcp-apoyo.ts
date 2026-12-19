// Apoyo de las pruebas MCP (F17–F19): app en memoria con Alba y Bea, sus proyectos y un cliente MCP por inject.
import { crearApp } from '../../src/app.js'
import type { Actor } from '../../src/acceso/acceso.js'
import { crearClave } from '../../src/cuentas/claves.js'
import { crearDocumento } from '../../src/dominio/documentos.js'
import type { BrainApp, DocType, Embedder, Permission } from '../../src/dominio/tipos.js'

export const T0 = new Date('2026-12-01T09:00:00.000Z')
export const ORIGEN = 'https://cerebro.prueba'
/** Sin significado: la búsqueda va solo por palabras (la lista «significado» devuelve vacío si el embedder falla). */
export const embedderNulo: Embedder = {
  model: 'nulo',
  dimensions: 1024,
  similarityThreshold: 0.5,
  embed: async () => {
    throw new Error('sin significado en estas pruebas')
  },
}
export const cuenta = (user_id: string): Actor => ({ user_id, role: 'member', scope: null, key_permission: null, key_id: null })

/** Alba es titular de Atlas, Boreal y su personal; Bea tiene su personal. Sin concesiones. */
export async function montarMcp(): Promise<BrainApp> {
  const app = await crearApp({ database: { kind: 'pglite' }, embedder: embedderNulo, clock: () => T0, publicOrigin: ORIGEN, autoIndex: false })
  for (const u of ['alba', 'bea']) {
    await app.db.query("INSERT INTO users (id, email, display_name, password_hash, role, created_at) VALUES ($1, $1 || '@e.es', initcap($1), 'x', 'member', $2)", [u, T0])
  }
  await app.db.query(
    `INSERT INTO projects (id, name, kind, owner_id, created_at) VALUES ('atlas', 'Atlas', 'project', 'alba', $1), ('boreal', 'Boreal', 'project', 'alba', $1),
     ('palba', 'Personal', 'personal', 'alba', $1), ('pbea', 'Personal', 'personal', 'bea', $1)`,
    [T0],
  )
  return app
}

export async function doc(app: BrainApp, user: string, project_id: string, type: DocType, title: string, body = `Texto de ${title}.`): Promise<string> {
  return (await crearDocumento(app.db, cuenta(user), T0, { project_id, type, title, body })).document_id
}

export async function claveDe(app: BrainApp, user: string, project_ids: string[], permission: Permission): Promise<string> {
  return (await crearClave(app.db, cuenta(user), T0, { name: `clave-${permission}`, project_ids, permission })).secret
}

/** Lee una respuesta MCP: JSON directo o SSE de un mensaje («data: {...}»). */
function mensaje(texto: string): any {
  const t = texto.trim()
  if (t.startsWith('{')) return JSON.parse(t)
  const datos = t.split('\n').filter((l) => l.startsWith('data:'))
  return datos.length ? JSON.parse((datos[datos.length - 1] as string).slice(5)) : null
}

let id = 0
export async function rpc(app: BrainApp, clave: string | null, method: string, params: unknown, extra: Record<string, string> = {}): Promise<{ status: number; m: any }> {
  id += 1
  const headers: Record<string, string> = { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...extra }
  if (method !== 'initialize') headers['mcp-protocol-version'] = '2025-06-18'
  if (clave) headers.authorization = `Bearer ${clave}`
  const r = await app.http.inject({ method: 'POST', url: '/mcp', headers, payload: JSON.stringify({ jsonrpc: '2.0', id, method, params }) })
  let m: any = null
  try {
    m = r.body ? mensaje(r.body) : null
  } catch {
    m = null
  }
  return { status: r.statusCode, m }
}

/** tools/call: `{ ok: true, data }` o `{ ok: false, error }` (código de dominio, `RPC_<n>` o `HTTP_<n>`). */
export async function llamar(app: BrainApp, clave: string, name: string, args: unknown): Promise<{ ok: true; data: any } | { ok: false; error: string }> {
  const r = await rpc(app, clave, 'tools/call', { name, arguments: args })
  if (r.status !== 200) return { ok: false, error: `HTTP_${r.status}` }
  if (r.m?.error) return { ok: false, error: `RPC_${r.m.error.code}` }
  const res = r.m?.result
  if (res?.isError) return { ok: false, error: res.structuredContent?.error ?? 'SIN_CODIGO' }
  return { ok: true, data: res?.structuredContent }
}

export async function nombres(app: BrainApp, clave: string): Promise<string[]> {
  return ((await rpc(app, clave, 'tools/list', {})).m?.result?.tools ?? []).map((t: { name: string }) => t.name)
}
