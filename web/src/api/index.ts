// Única puerta de acceso a datos de la web. Por defecto, el servidor real (`real.ts`, docs/diseno/CONTRATO-API.md).
// La implementación falsa (`falsa.ts`, datos de web/src/ejemplo/) se queda para diseñar y para las capturas:
// se elige con `?falsa=1` en la dirección o compilando con `VITE_API=falsa`.
import type {
  AccountRow, AgentClient, AgentSession, ConnectionStep, Document, DocumentChanges, DocumentSummary, DocType, GraphScene, Grant, Invitation,
  GraphFilters, LinkType, McpKey, NewMcpKey, Permission, Project, Proposal, SearchFilters, SearchResult, Suggestion, User,
} from './tipos'
import { ApiFalsa } from './falsa'
import { ApiReal } from './real'

export * from './tipos'
export { EVENTO_SIN_SESION } from './real'

export interface Api {
  // Cuenta
  sesion(): Promise<User | null>
  entrar(email: string, password: string): Promise<User>
  salir(): Promise<void>
  /** Datos de una invitación por su enlace secreto. Error INVALID_LINK si no sirve («Este enlace ya no sirve»). */
  invitacion(token: string): Promise<{ email: string; expires_at: string }>
  aceptarInvitacion(token: string, display_name: string, password: string): Promise<User>
  /** Enlace de cambio de contraseña de un solo uso (lo genera la administración). Error INVALID_LINK si no sirve. */
  cambiarContrasena(token: string, password: string): Promise<void>

  // Proyectos y documentos
  proyectos(): Promise<Project[]>
  proyecto(project_id: string): Promise<Project>
  crearProyecto(name: string): Promise<Project>
  /** Vincula una dirección git (la de `git remote get-url origin`). Solo el titular. */
  vincularRepositorio(project_id: string, url: string): Promise<Project>
  quitarRepositorio(project_id: string, url: string): Promise<Project>
  documentos(project_id: string): Promise<DocumentSummary[]>
  documento(document_id: string): Promise<Document>
  crearDocumento(project_id: string, type: DocType, title: string, body: string, tags: string[]): Promise<Document>
  /** Error CONFLICT si `revision_id` ya no es la vigente. */
  guardarDocumento(document_id: string, revision_id: string, cambios: DocumentChanges): Promise<Document>
  fijar(document_id: string, pinned: boolean): Promise<Document>
  publicar(document_id: string, is_public: boolean): Promise<Document>
  heredarProyecto(document_id: string, inherits: boolean): Promise<Document>
  marcarUso(document_id: string): Promise<void>

  // Acceso
  accesosDocumento(document_id: string): Promise<Grant[]>
  accesosProyecto(project_id: string): Promise<Grant[]>
  darAccesoDocumento(document_id: string, email: string, permission: Permission): Promise<Grant[]>
  quitarAccesoDocumento(document_id: string, user_id: string): Promise<Grant[]>
  darAccesoProyecto(project_id: string, email: string, permission: Permission): Promise<Grant[]>
  quitarAccesoProyecto(project_id: string, user_id: string): Promise<Grant[]>

  // Enlaces
  crearEnlace(from_document_id: string, to_document_id: string, type: LinkType): Promise<Document>
  quitarEnlace(from_document_id: string, to_document_id: string, type: LinkType): Promise<Document>
  sugerencias(document_id: string): Promise<Suggestion[]>
  /** Confirmar crea un enlace `relaciona` igual que uno hecho a mano. */
  confirmarSugerencia(from_document_id: string, to_document_id: string): Promise<Document>

  // Buscar y grafo
  buscar(q: string, filtros: SearchFilters): Promise<SearchResult[]>
  /** Con filtros, el servidor solo manda lo elegido; `too_big` se cuenta después de filtrar (más de 500 nodos o 2.000 enlaces). */
  grafo(filtros?: GraphFilters): Promise<GraphScene>

  // Bandeja de propuestas
  propuestas(): Promise<Proposal[]>
  confirmarPropuesta(proposal_id: string, cambios?: DocumentChanges): Promise<Document>
  descartarPropuesta(proposal_id: string): Promise<void>

  // Rastro privado de sesiones (D16): solo las de la cuenta actual, nunca de otra persona
  sesiones(): Promise<AgentSession[]>

  // Conectar agentes
  direccionMcp(): string
  /** Kit de conexión de cada cliente, tal cual lo da el servidor (hoy, cuatro pasos; D15.4). */
  kitConexion(cliente: AgentClient): Promise<ConnectionStep[]>
  claves(): Promise<McpKey[]>
  crearClave(name: string, project_ids: string[], permission: Permission): Promise<NewMcpKey>
  revocarClave(key_id: string): Promise<McpKey>

  // Administración
  invitaciones(): Promise<Invitation[]>
  crearInvitacion(email: string): Promise<{ invitation: Invitation; link: string }>
  cancelarInvitacion(invitation_id: string): Promise<Invitation>
  cuentas(): Promise<AccountRow[]>
  inhabilitarCuenta(user_id: string, disabled: boolean): Promise<AccountRow>
  enlaceCambioContrasena(user_id: string): Promise<string>
}

/** true = datos de ejemplo (`?falsa=1` o `VITE_API=falsa`); false = servidor real. */
export const usaFalsa: boolean =
  import.meta.env?.VITE_API === 'falsa' ||
  (typeof location !== 'undefined' && new URLSearchParams(location.search).has('falsa'))

export const api: Api = usaFalsa ? new ApiFalsa() : new ApiReal()
