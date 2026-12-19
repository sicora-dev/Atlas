// Contrato de Atlas en código: solo tipos. Lo importan las fichas, las pruebas y la web
// (con `import type`). Nadie lo cambia sin pasar por el arquitecto. Fuente: docs/plan/PLAN-V1.md.
// Los nombres de los campos que viajan por HTTP y MCP van en inglés y snake_case (como web/src/api).
import type { FastifyInstance } from 'fastify'

// ───────────── Valores cerrados ─────────────

/** Tipo de documento («por funciones», PETICION req. 6). */
export type DocType = 'episodio' | 'nota' | 'hecho' | 'decision' | 'guia' | 'concepto'
/** Tipos que puede tener una síntesis confirmada (D7). */
export type SynthesisType = 'hecho' | 'decision' | 'guia' | 'concepto'
/** Enlaces que una persona o un agente crea a mano. */
export type ManualLinkType = 'relaciona' | 'depende_de' | 'parte_de' | 'contradice' | 'sustituye'
/** Todos los enlaces: `se_basa_en` solo nace al confirmar una propuesta (D7). */
export type LinkType = ManualLinkType | 'se_basa_en'
/** Nivel de una concesión o de una clave MCP. Escribir incluye leer. */
export type Permission = 'read' | 'write'
/** Qué puede hacer la cuenta actual en un proyecto. `documents` = solo ve documentos sueltos compartidos o públicos. */
export type Access = 'owner' | 'write' | 'read' | 'documents'
/** Clase de proyecto. Hay exactamente un `personal` por cuenta y nunca se comparte (D3, D6f). */
export type ProjectKind = 'personal' | 'project'
/** Códigos de error de la web (cuerpo `{ error }`) y de MCP (`structuredContent.error` con `isError`). */
export type ErrorCode =
  | 'UNAUTHENTICATED' // 401: sin sesión, sesión cerrada, clave revocada o cuenta inhabilitada
  | 'NOT_FOUND' // 404: no existe o no se puede leer (misma respuesta, D6c)
  | 'FORBIDDEN' // 403: se puede leer pero no hacer esto (solo tras comprobar la lectura)
  | 'CONFLICT' // 409: revision_id que ya no es la vigente, o dato único repetido
  | 'INVALID' // 400: datos que no cumplen el formato
  | 'INVALID_LINK' // 400: enlace de invitación o de cambio de contraseña usado, caducado o falso
  | 'INTERNAL' // 500: fallo del servidor; nunca lleva detalles
/** Cuerpo de cualquier respuesta de error de la web. Nunca lleva identificadores ni motivos ajenos. */
export interface ErrorBody {
  error: ErrorCode
  message?: string // texto en llano para quien hace la acción; nunca lleva datos de otra persona
}

// ───────────── Cuentas ─────────────

export interface User {
  user_id: string // identificador opaco
  email: string // correo normalizado (minúsculas, sin espacios)
  display_name: string // nombre visible
  role: 'admin' | 'member' // admin = gestiona invitaciones y cuentas; no ve contenido ajeno (D3)
  status: 'active' | 'disabled'
}
/** Fila de la pantalla de administración. */
export interface AccountRow extends User {
  created_at: string // ISO 8601
}
export interface Invitation {
  invitation_id: string
  email: string // a quién va ligada; el alta usa este correo
  created_at: string
  expires_at: string // created_at + 72 h (D2)
  status: 'pendiente' | 'usada' | 'caducada' | 'cancelada'
}

// ───────────── Proyectos y documentos ─────────────

export interface Project {
  project_id: string
  name: string
  kind: ProjectKind
  owner_id: string
  owner_name: string
  my_access: Access
  visible_count: number // documentos que esta cuenta puede leer en él; nunca el total
  updated_at: string | null // última edición entre los documentos que esta cuenta puede leer
  repositories: string[] // repositorios vinculados (D15); solo se rellena para el titular
}
/** Referencia corta a un documento visible. */
export interface DocumentRef {
  document_id: string
  project_id: string
  project_name: string
  type: DocType
  title: string
}
export interface DocumentSummary {
  document_id: string
  project_id: string
  type: DocType
  title: string
  tags: string[]
  pinned: boolean // fijado por el titular: va siempre arriba (D8)
  is_public: boolean // lo leen todas las cuentas activas (D1)
  updated_at: string
}
/** Enlace visto desde el documento abierto. Solo existe en la respuesta si se leen los dos extremos (D6d). */
export interface DocLink {
  from_document_id: string
  to_document_id: string
  type: LinkType
  other: DocumentRef // el otro extremo
  direction: 'out' | 'in' // out = sale del documento abierto
}
export interface Document extends DocumentSummary {
  body: string
  author_id: string
  author_name: string
  created_at: string
  revision_id: string // opaca; cambia en cada edición de título, texto o etiquetas
  inherits_project: boolean // true = lo leen o editan quienes tengan concesión del proyecto
  can_write: boolean
  is_owner: boolean // titular del proyecto: fija, publica, cambia herencia y concede
  project_kind: ProjectKind
  project_name: string
  links: DocLink[]
  sources: DocumentRef[] // episodios visibles en los que se basa (enlaces `se_basa_en` salientes)
  indexed: boolean // false = pendiente de indexar por significado (D9)
}
export interface NewDocument {
  project_id: string
  type: DocType
  title: string // 1 a 200 caracteres
  body: string // 0 a 100 000 caracteres
  tags?: string[] // hasta 20, cada una de 1 a 40 caracteres; se guardan en minúsculas y sin acentos
}
export interface DocumentChanges {
  title?: string
  body?: string
  tags?: string[]
}
/** Vía por la que una persona tiene acceso; la ve solo el titular. */
export interface Grant {
  user_id: string
  display_name: string
  email: string
  permission: Permission
  via: 'directo' | 'proyecto'
}

// ───────────── Búsqueda, grafo, sugerencias y bandeja ─────────────

export interface SearchResult {
  document: DocumentRef
  snippet: string // hasta 240 caracteres del texto visible
  tags: string[]
  pinned: boolean
  match: 'palabras' | 'significado' | 'ambos' // de qué lista de la fusión RRF salió (D9)
}
export interface SearchResponse {
  results: SearchResult[]
  next_cursor: string | null // opaco; null si no hay más
}
export interface GraphNode {
  document_id: string
  project_id: string
  project_name: string
  type: DocType
  title: string
  degree: number // enlaces visibles de la escena
  pinned: boolean
}
export interface GraphEdge {
  from_document_id: string
  to_document_id: string
  type: LinkType
  cross_project: boolean
}
export interface GraphScene {
  nodes: GraphNode[]
  edges: GraphEdge[]
  too_big: boolean // true si pasa de 500 nodos o 2000 enlaces: nodes y edges van vacíos
}
export interface Suggestion {
  document: DocumentRef // siempre de otro proyecto y legible por quien pregunta
  reason: string // motivo comprobable en contenido visible, en español llano
}
/** Síntesis propuesta por un agente (D7), en la bandeja de quien puede escribir en el proyecto y leer sus fuentes. */
export interface Proposal {
  proposal_id: string
  project_id: string
  project_name: string
  type: SynthesisType
  title: string
  body: string
  tags: string[]
  sources: DocumentRef[]
  proposed_by: string // nombre visible de la cuenta de la clave que la propuso
  created_at: string
}

// ───────────── Claves MCP ─────────────

export interface McpKey {
  key_id: string
  name: string
  project_ids: string[] // alcance; solo proyectos que la cuenta aún puede ver
  permission: Permission
  created_at: string
  last_used_at: string | null
  revoked_at: string | null
}
export interface NewMcpKey {
  key: McpKey
  secret: string // `cb_` + 43 caracteres base64url; se enseña una sola vez y se guarda como huella sha256
}

// ───────────── MCP: entrada y salida de cada herramienta ─────────────

export interface ContextItem {
  document_id: string
  project_id: string
  type: DocType
  title: string
  snippet: string // hasta 400 caracteres
  reason?: string // en vecinos: «enlazado con "<título>" (<tipo de enlace>)»
}
export interface McpTools {
  project_list: { in: Record<string, never>; out: { projects: Array<Pick<Project, 'project_id' | 'name' | 'kind' | 'my_access'>> } }
  project_resolve: { in: { repo_url: string }; out: { project_id: string | null; name: string | null; via: 'repositorio' | 'personal' | 'ninguno' } }
  document_search: {
    in: { q?: string; project_ids?: string[]; types?: DocType[]; limit?: number; cursor?: string }
    out: { results: Array<DocumentRef & { snippet: string; match: SearchResult['match'] }>; next_cursor: string | null }
  }
  document_get: {
    in: { document_id: string }
    out: Pick<Document, 'document_id' | 'project_id' | 'project_name' | 'type' | 'title' | 'body' | 'tags' | 'author_name' | 'created_at' | 'updated_at' | 'revision_id' | 'pinned' | 'is_public' | 'sources'>
  }
  graph_neighbors: { in: { document_id: string; link_types?: LinkType[]; limit?: number; cursor?: string }; out: { links: DocLink[]; next_cursor: string | null } }
  association_suggest: { in: { document_id: string }; out: { suggestions: Suggestion[] } }
  context_get: {
    in: { project_id: string; goal?: string }
    out: { project_id: string; pinned: ContextItem[]; stable: ContextItem[]; episodes: ContextItem[]; neighbors: ContextItem[]; recent_trail: string[] }
  }
  document_create: { in: NewDocument; out: { document_id: string; revision_id: string } }
  document_update: { in: DocumentChanges & { document_id: string; revision_id: string }; out: { document_id: string; revision_id: string } }
  link_create: { in: { from_document_id: string; to_document_id: string; type: ManualLinkType }; out: { created: boolean } }
  link_remove: { in: { from_document_id: string; to_document_id: string; type: ManualLinkType }; out: { removed: true } }
  memory_mark_used: { in: { document_id: string }; out: { recorded: true } }
  consolidation_propose: {
    in: { project_id: string; source_document_ids: string[]; type: SynthesisType; title: string; body: string; tags?: string[] }
    out: { proposal_id: string }
  }
  session_start: { in: { client: string; repo_url?: string }; out: { session_id: string; project_id: string | null; save_project_id: string | null } }
  episode_save: {
    in: { session_id: string; topic: string; title: string; body: string; tags?: string[] }
    out: { document_id: string; revision_id: string; created: boolean }
  }
  trail_add: { in: { session_id: string; text: string }; out: { recorded: true } }
  session_end: { in: { session_id: string; summary: string }; out: { document_id: string | null } }
}
export type McpToolName = keyof McpTools
/** Herramientas que una clave de solo lectura no ve en tools/list y no puede llamar. */
export type McpWriteTool =
  | 'document_create' | 'document_update' | 'link_create' | 'link_remove' | 'memory_mark_used'
  | 'consolidation_propose' | 'session_start' | 'episode_save' | 'trail_add' | 'session_end'

// ───────────── Piezas inyectables ─────────────

/** Servicio de significado (D9). En producción, bge-m3 por Ollama; en pruebas, uno falso y determinista. */
export interface Embedder {
  model: string // p. ej. 'bge-m3'
  dimensions: number // 1024: la columna es vector(1024)
  similarityThreshold: number // coseno mínimo para contar como «parecido»; medido por modelo (PLAN-V1 §8)
  embed(texts: string[]): Promise<number[][]> // un vector por texto; lanza si el servicio no responde
}
/** Reloj inyectable. Todo lo que depende de la hora (caducidades, activación, fechas) lo usa; nunca now() en SQL. */
export type Clock = () => Date

/** Acceso a PostgreSQL igual para PGlite (pruebas y desarrollo) y para `pg` (producción). */
export interface Database {
  /** Una sentencia con parámetros $1..$n. Devuelve las filas. */
  query<Row = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<Row[]>
  /** Varias sentencias sin parámetros (migraciones). */
  exec(sql: string): Promise<void>
  /** Transacción: si `fn` lanza, se deshace todo y se relanza el error. */
  transaction<T>(fn: (tx: Pick<Database, 'query'>) => Promise<T>): Promise<T>
  close(): Promise<void>
}
export type DatabaseOptions =
  | { kind: 'pglite'; dataDir?: string } // sin dataDir = en memoria
  | { kind: 'pg'; url: string }

// ───────────── La fábrica ─────────────

export interface AppOptions {
  database: DatabaseOptions
  embedder: Embedder
  clock?: Clock // por defecto () => new Date()
  publicOrigin: string // https://cerebro.ejemplo.es, sin barra final: enlaces de invitación y Origin de /mcp
  autoIndex?: boolean // por defecto true: indexa en segundo plano tras guardar. Las pruebas lo ponen a false
  webDir?: string // carpeta con la web compilada (dist/web); si no existe, no se sirve web
  kitDir?: string // carpeta kit/ con los hooks y el plugin (D15); se sirve en /kit/
}
/** Órdenes de consola del servidor (D2): no hay ruta HTTP para ellas. */
export interface Console {
  /** Crea la primera cuenta de administración. Lanza si ya hay alguna cuenta admin. */
  createAdmin(input: { email: string; display_name: string; password: string }): Promise<User>
  /** Enlace de cambio de contraseña de un solo uso (72 h) para una cuenta; lanza si no existe. */
  passwordLink(email: string): Promise<string>
}
export interface BrainApp {
  http: FastifyInstance // web (/api/*), MCP (/mcp), kit (/kit/*) y salud (/api/salud)
  console: Console
  db: Database // misma conexión que usa la app; las pruebas la usan solo para mirar huellas
  /** Indexa por significado los documentos pendientes. Devuelve cuántos indexó. Si el embedder falla, 0 y siguen pendientes. */
  indexPending(): Promise<number>
  close(): Promise<void>
}
/** Firma de `crearApp` en `src/app.ts`: aplica las migraciones pendientes y devuelve la app lista (sin escuchar). */
export type CrearApp = (options: AppOptions) => Promise<BrainApp>
