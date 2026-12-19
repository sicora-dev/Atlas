// Tipos de datos de la web. Mandan los del contrato del servidor (src/dominio/tipos.ts, solo lectura):
// se importan tal cual, sin copiarlos, para que un cambio del contrato rompa la compilación de la web.
// Aquí solo quedan los tipos propios de la web (filtros, kit, rastro de sesiones) y el error con NETWORK.
import type { DocType, DocumentRef, ErrorCode, LinkType } from '../../../src/dominio/tipos'

export type {
  Access, AccountRow, DocLink, DocType, Document, DocumentChanges, DocumentRef, DocumentSummary, ErrorBody, ErrorCode,
  GraphEdge, GraphNode, GraphScene, Grant, Invitation, LinkType, ManualLinkType, McpKey, NewMcpKey, Permission, Project,
  ProjectKind, Proposal, SearchResponse, SearchResult, Suggestion, SynthesisType, User,
} from '../../../src/dominio/tipos'

/** Filtros de la búsqueda. Nada se oculta por poca activación (D8): solo cambia el orden. */
export interface SearchFilters {
  project_ids?: string[]
  types?: DocType[]
}

/** Filtros del grafo que aplica el servidor (`GET /api/grafo?project_ids=…&types=…&link_types=…&cross_only=1`).
 *  `project_ids` y `types` eligen los nodos; `link_types` y `cross_only`, solo los enlaces. Vacío o ausente = no filtra. */
export interface GraphFilters {
  project_ids?: string[]
  types?: DocType[]
  link_types?: LinkType[]
  cross_only?: boolean
}

/** Un paso del kit de conexión de un agente. Lo da el servidor (GET /api/kit/:cliente): así siempre coincide con su versión. */
export interface ConnectionStep {
  title: string
  explanation: string
  /** Texto listo para copiar. Nunca lleva la clave: se lee de una variable de entorno. */
  code: string
  /** Dónde se pega, si es un archivo. */
  where?: string
}
/** Clientes con kit en el servidor: `GET /api/kit/hermes` y `GET /api/kit/claude_code`. */
export type AgentClient = 'hermes' | 'claude_code'

/** Rastro privado de una sesión de un agente (D16): solo lo ve su autor. */
export interface AgentSession {
  session_id: string
  /** Nombre de la clave con la que entró el agente. */
  key_name: string
  /** Texto libre que mandó el agente al empezar: `claude_code`, `hermes` u otro. */
  client: string
  /** Proyecto donde trabajó (por el repositorio vinculado), el cerebro personal o ninguno. */
  project_id: string | null
  project_name: string | null
  /** true solo si la sesión era de un proyecto que la cuenta ya no ve: entonces `project_id` y `project_name` llegan a null.
   *  Con `project_id: null` y sin `project_lost`, la sesión no tenía proyecto (CONTRATO-API, ronda B3b). */
  project_lost?: boolean
  started_at: string
  ended_at: string | null
  /** Por qué se cerró (CONTRATO-API, ronda B4): `cliente` = la cerró su agente; `inactividad` = el servidor, tras 4 horas
   *  sin uso (`ended_at` es entonces la última actividad y no hay resumen de cierre); `null` = sigue abierta. */
  end_reason?: 'cliente' | 'inactividad' | null
  /** Lo que pidió la persona, en orden, y al final el resumen de cierre que manda el gancho o el plugin.
   *  Sin lo marcado como privado ni claves. */
  prompts: { at: string; text: string }[]
  /** Episodios que se guardaron durante la sesión y que la persona puede ver hoy. */
  episodes: DocumentRef[]
}

/** Códigos del contrato más `NETWORK`, que es solo de la web (sin respuesta del servidor). */
export type ApiErrorCode = ErrorCode | 'NETWORK'

export class ApiError extends Error {
  code: ApiErrorCode
  constructor(code: ApiErrorCode, message: string) {
    super(message)
    this.code = code
  }
}
