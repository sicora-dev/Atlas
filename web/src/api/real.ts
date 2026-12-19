// Implementación real de la API: el servidor de Atlas en el mismo origen (/api/...).
// Rutas, entradas y salidas: docs/diseno/CONTRATO-API.md. La cookie de sesión (cb_sesion) la manda el navegador solo.
// Los errores llegan como `{ error: <ErrorCode>, message? }`: aquí se pasan a ApiError con un texto en llano.
// Si el cuerpo trae `message`, gana ese texto; si no, el de la función (MENSAJES_DE) o el general del código.
import type { Api } from './index'
import {
  ApiError, type AccountRow, type AgentClient, type AgentSession, type ApiErrorCode, type ConnectionStep, type Document,
  type DocumentChanges, type DocumentSummary, type DocType, type ErrorCode, type GraphFilters, type GraphScene, type Grant, type Invitation,
  type LinkType, type McpKey, type NewMcpKey, type Permission, type Project, type Proposal, type SearchFilters,
  type SearchResponse, type SearchResult, type Suggestion, type User,
} from './tipos'

/** Texto general de cada código cuando la función no dice otro. */
export const MENSAJE: Record<ApiErrorCode, string> = {
  UNAUTHENTICATED: 'Tu sesión ha terminado. Vuelve a entrar.',
  NOT_FOUND: 'No existe o ya no tienes acceso.',
  FORBIDDEN: 'No puedes hacer esto aquí.',
  CONFLICT: 'Alguien lo ha cambiado mientras tanto. Vuelve a cargarlo.',
  INVALID: 'Revisa los datos: alguno no es válido.',
  INVALID_LINK: 'Este enlace ya no sirve.',
  INTERNAL: 'Atlas ha tenido un fallo. Prueba otra vez en un momento.',
  NETWORK: 'No hay conexión con Atlas.',
}

/** Texto literal del caso de la última cuenta de administración (CONTRATO-API, ficha F15d). */
export const ULTIMA_ADMIN = 'No se puede inhabilitar: es la última cuenta de administración activa.'

type Mensajes = Partial<Record<ApiErrorCode, string>>

const CODIGOS: readonly ErrorCode[] = ['UNAUTHENTICATED', 'NOT_FOUND', 'FORBIDDEN', 'CONFLICT', 'INVALID', 'INVALID_LINK', 'INTERNAL']
const CODIGO_POR_ESTADO: Record<number, ErrorCode> = { 400: 'INVALID', 401: 'UNAUTHENTICATED', 403: 'FORBIDDEN', 404: 'NOT_FOUND', 409: 'CONFLICT' }

/** Aviso a la app de que la sesión ya no vale (para volver a «Entrar»). */
export const EVENTO_SIN_SESION = 'cerebro:sin-sesion'

/** Rutas donde un 401 es la respuesta esperada y no significa «se ha cerrado la sesión». */
const SIN_AVISO_401 = new Set(['/api/sesion', '/api/invitacion/consultar', '/api/registro', '/api/contrasena'])

/** Pasa una respuesta de error a ApiError. Exportada para las pruebas. */
export async function errorDe(res: Response, mensajes: Mensajes = {}): Promise<ApiError> {
  let cuerpo: unknown = null
  try { cuerpo = await res.json() } catch { /* sin cuerpo JSON */ }
  const c = (cuerpo ?? {}) as { error?: unknown; message?: unknown }
  const code: ErrorCode = typeof c.error === 'string' && (CODIGOS as readonly string[]).includes(c.error)
    ? (c.error as ErrorCode)
    : res.status >= 500 ? 'INTERNAL' : (CODIGO_POR_ESTADO[res.status] ?? 'INVALID')
  const texto = typeof c.message === 'string' && c.message.trim() ? c.message : (mensajes[code] ?? MENSAJE[code])
  return new ApiError(code, texto)
}

export type Fetch = (input: string, init?: RequestInit) => Promise<Response>

export class ApiReal implements Api {
  /** `pedir` se puede cambiar en las pruebas por un fetch simulado. */
  constructor(private readonly pedir: Fetch = (i, o) => fetch(i, o), private readonly origen?: string) {}

  private async llamar<T>(metodo: string, ruta: string, cuerpo?: unknown, mensajes: Mensajes = {}): Promise<T> {
    const init: RequestInit = { method: metodo, credentials: 'same-origin', headers: { accept: 'application/json' } }
    if (cuerpo !== undefined) {
      init.headers = { accept: 'application/json', 'content-type': 'application/json' }
      init.body = JSON.stringify(cuerpo)
    }
    let res: Response
    try {
      res = await this.pedir(ruta, init)
    } catch {
      throw new ApiError('NETWORK', mensajes.NETWORK ?? MENSAJE.NETWORK)
    }
    if (!res.ok) {
      const e = await errorDe(res, mensajes)
      if (e.code === 'UNAUTHENTICATED' && !SIN_AVISO_401.has(ruta.split('?')[0]!) && typeof window !== 'undefined') {
        window.dispatchEvent(new Event(EVENTO_SIN_SESION))
      }
      throw e
    }
    if (res.status === 204) return undefined as T
    const texto = await res.text()
    if (!texto) return undefined as T
    try { return JSON.parse(texto) as T } catch { throw new ApiError('INTERNAL', MENSAJE.INTERNAL) }
  }

  private get<T>(ruta: string, m?: Mensajes) { return this.llamar<T>('GET', ruta, undefined, m) }
  private post<T>(ruta: string, cuerpo?: unknown, m?: Mensajes) { return this.llamar<T>('POST', ruta, cuerpo, m) }
  private put<T>(ruta: string, cuerpo: unknown, m?: Mensajes) { return this.llamar<T>('PUT', ruta, cuerpo, m) }
  private patch<T>(ruta: string, cuerpo: unknown, m?: Mensajes) { return this.llamar<T>('PATCH', ruta, cuerpo, m) }
  private del<T>(ruta: string, cuerpo?: unknown, m?: Mensajes) { return this.llamar<T>('DELETE', ruta, cuerpo, m) }

  // ——— cuenta ———
  async sesion(): Promise<User | null> {
    try { return await this.get<User>('/api/sesion') } catch (e) {
      if (e instanceof ApiError && e.code === 'UNAUTHENTICATED') return null
      throw e
    }
  }
  entrar(email: string, password: string): Promise<User> {
    const malos = 'El correo o la contraseña no son correctos.'
    return this.post<User>('/api/sesion', { email, password }, { UNAUTHENTICATED: malos, INVALID: malos })
  }
  salir(): Promise<void> { return this.del<void>('/api/sesion') }
  invitacion(token: string): Promise<{ email: string; expires_at: string }> {
    // El secreto va en el cuerpo, nunca en la ruta (choque 5 de DUDAS).
    return this.post('/api/invitacion/consultar', { token })
  }
  aceptarInvitacion(token: string, display_name: string, password: string): Promise<User> {
    return this.post<User>('/api/registro', { token, display_name, password }, {
      INVALID: 'Revisa los datos: el nombre, de 1 a 80 caracteres, y la contraseña, de 8 a 200.',
      CONFLICT: 'Ese correo ya tiene cuenta. Entra con él.',
    })
  }
  cambiarContrasena(token: string, password: string): Promise<void> {
    return this.post<void>('/api/contrasena', { token, password }, { INVALID: 'La contraseña necesita de 8 a 200 caracteres.' })
  }

  // ——— proyectos y documentos ———
  proyectos(): Promise<Project[]> { return this.get('/api/proyectos') }
  proyecto(id: string): Promise<Project> { return this.get(`/api/proyectos/${enc(id)}`) }
  crearProyecto(name: string): Promise<Project> {
    return this.post('/api/proyectos', { name }, { INVALID: 'Ponle un nombre de 1 a 120 caracteres.', CONFLICT: 'Ya tienes un proyecto con ese nombre.' })
  }
  vincularRepositorio(project_id: string, url: string): Promise<Project> {
    return this.post(`/api/proyectos/${enc(project_id)}/repositorios`, { url }, REPO)
  }
  quitarRepositorio(project_id: string, url: string): Promise<Project> {
    return this.del(`/api/proyectos/${enc(project_id)}/repositorios`, { url }, REPO)
  }
  documentos(project_id: string): Promise<DocumentSummary[]> { return this.get(`/api/proyectos/${enc(project_id)}/documentos`) }
  documento(id: string): Promise<Document> { return this.get(`/api/documentos/${enc(id)}`) }
  crearDocumento(project_id: string, type: DocType, title: string, body: string, tags: string[]): Promise<Document> {
    return this.post('/api/documentos', { project_id, type, title, body, tags }, {
      FORBIDDEN: 'Solo puedes leer en este proyecto.',
      INVALID: 'Revisa el título (de 1 a 200 caracteres) y las etiquetas (hasta 20, de 1 a 40 caracteres cada una).',
    })
  }
  guardarDocumento(id: string, revision_id: string, cambios: DocumentChanges): Promise<Document> {
    return this.patch(`/api/documentos/${enc(id)}`, { revision_id, ...cambios }, {
      CONFLICT: 'Alguien lo ha cambiado mientras lo editabas.',
      FORBIDDEN: 'Solo puedes leer este documento.',
      INVALID: 'Revisa el título (de 1 a 200 caracteres) y las etiquetas (hasta 20, de 1 a 40 caracteres cada una).',
    })
  }
  fijar(id: string, pinned: boolean): Promise<Document> { return this.put(`/api/documentos/${enc(id)}/fijado`, { pinned }, TITULAR) }
  publicar(id: string, is_public: boolean): Promise<Document> { return this.put(`/api/documentos/${enc(id)}/publico`, { is_public }, TITULAR) }
  heredarProyecto(id: string, inherits: boolean): Promise<Document> {
    return this.put(`/api/documentos/${enc(id)}/herencia`, { inherits_project: inherits }, TITULAR)
  }
  marcarUso(id: string): Promise<void> { return this.post(`/api/documentos/${enc(id)}/uso`) }

  // ——— acceso ———
  accesosDocumento(id: string): Promise<Grant[]> { return this.get(`/api/documentos/${enc(id)}/accesos`) }
  accesosProyecto(id: string): Promise<Grant[]> { return this.get(`/api/proyectos/${enc(id)}/accesos`) }
  darAccesoDocumento(id: string, email: string, permission: Permission): Promise<Grant[]> {
    return this.put(`/api/documentos/${enc(id)}/accesos`, { email, permission }, ACCESO)
  }
  quitarAccesoDocumento(id: string, user_id: string): Promise<Grant[]> { return this.del(`/api/documentos/${enc(id)}/accesos/${enc(user_id)}`, undefined, ACCESO) }
  darAccesoProyecto(id: string, email: string, permission: Permission): Promise<Grant[]> {
    return this.put(`/api/proyectos/${enc(id)}/accesos`, { email, permission }, ACCESO)
  }
  quitarAccesoProyecto(id: string, user_id: string): Promise<Grant[]> { return this.del(`/api/proyectos/${enc(id)}/accesos/${enc(user_id)}`, undefined, ACCESO) }

  // ——— enlaces ———
  crearEnlace(from_document_id: string, to_document_id: string, type: LinkType): Promise<Document> {
    return this.post('/api/enlaces', { from_document_id, to_document_id, type }, ENLACE)
  }
  quitarEnlace(from_document_id: string, to_document_id: string, type: LinkType): Promise<Document> {
    return this.del('/api/enlaces', { from_document_id, to_document_id, type }, ENLACE)
  }
  sugerencias(id: string): Promise<Suggestion[]> { return this.get(`/api/documentos/${enc(id)}/sugerencias`) }
  confirmarSugerencia(from: string, to: string): Promise<Document> { return this.crearEnlace(from, to, 'relaciona') }

  // ——— buscar y grafo ———
  async buscar(q: string, filtros: SearchFilters): Promise<SearchResult[]> {
    const p = new URLSearchParams({ q: q.slice(0, 500), limit: '50' })
    if (filtros.project_ids?.length) p.set('project_ids', filtros.project_ids.join(','))
    if (filtros.types?.length) p.set('types', filtros.types.join(','))
    const r = await this.get<SearchResponse>(`/api/buscar?${p}`, { INVALID: 'Escribe algo más corto: hasta 500 caracteres.' })
    return r.results
  }
  grafo(filtros: GraphFilters = {}): Promise<GraphScene> {
    const p = new URLSearchParams()
    if (filtros.project_ids?.length) p.set('project_ids', filtros.project_ids.join(','))
    if (filtros.types?.length) p.set('types', filtros.types.join(','))
    if (filtros.link_types?.length) p.set('link_types', filtros.link_types.join(','))
    if (filtros.cross_only) p.set('cross_only', '1')
    const q = p.toString()
    return this.get(q ? `/api/grafo?${q}` : '/api/grafo')
  }

  // ——— bandeja ———
  propuestas(): Promise<Proposal[]> { return this.get('/api/propuestas') }
  confirmarPropuesta(id: string, cambios?: DocumentChanges): Promise<Document> {
    return this.post(`/api/propuestas/${enc(id)}/confirmar`, cambios ?? {}, PROPUESTA)
  }
  descartarPropuesta(id: string): Promise<void> { return this.post(`/api/propuestas/${enc(id)}/descartar`, undefined, PROPUESTA) }

  // ——— rastro de sesiones ———
  async sesiones(): Promise<AgentSession[]> {
    const lista = await this.get<AgentSession[]>('/api/sesiones')
    // Un proyecto que ya no se ve no deja rastro: ni id ni nombre, aunque el servidor mandara alguno (CONTRATO-API, B3b).
    // end_reason (B4): abierta = null; un valor desconocido o ausente en una sesión cerrada, también null (no se inventa el motivo).
    return lista.map((s) => {
      const end_reason = s.ended_at !== null && (s.end_reason === 'cliente' || s.end_reason === 'inactividad') ? s.end_reason : null
      return s.project_lost === true
        ? { ...s, project_id: null, project_name: null, project_lost: true, end_reason }
        : { ...s, project_lost: false, end_reason }
    })
  }

  // ——— agentes ———
  direccionMcp(): string {
    const o = this.origen ?? (typeof location === 'undefined' ? '' : location.origin)
    return `${o}/mcp`
  }
  kitConexion(cliente: AgentClient): Promise<ConnectionStep[]> { return this.get(`/api/kit/${enc(cliente)}`) }
  claves(): Promise<McpKey[]> { return this.get('/api/claves') }
  crearClave(name: string, project_ids: string[], permission: Permission): Promise<NewMcpKey> {
    return this.post('/api/claves', { name, project_ids, permission }, {
      INVALID: 'Ponle un nombre (de 1 a 80 caracteres) y elige de 1 a 50 proyectos.',
      NOT_FOUND: 'Alguno de esos proyectos ya no lo ves. Vuelve a cargar la página.',
    })
  }
  revocarClave(id: string): Promise<McpKey> { return this.del(`/api/claves/${enc(id)}`, undefined, { NOT_FOUND: 'Esta clave ya no está.' }) }

  // ——— administración ———
  invitaciones(): Promise<Invitation[]> { return this.get('/api/admin/invitaciones') }
  crearInvitacion(email: string): Promise<{ invitation: Invitation; link: string }> {
    return this.post('/api/admin/invitaciones', { email }, { CONFLICT: 'Ese correo ya tiene cuenta.', INVALID: 'Revisa el correo.' })
  }
  cancelarInvitacion(id: string): Promise<Invitation> {
    return this.del(`/api/admin/invitaciones/${enc(id)}`, undefined, { NOT_FOUND: 'Esta invitación ya no está.' })
  }
  cuentas(): Promise<AccountRow[]> { return this.get('/api/admin/cuentas') }
  inhabilitarCuenta(user_id: string, disabled: boolean): Promise<AccountRow> {
    return this.put(`/api/admin/cuentas/${enc(user_id)}/inhabilitada`, { disabled }, { INVALID: ULTIMA_ADMIN })
  }
  async enlaceCambioContrasena(user_id: string): Promise<string> {
    const r = await this.post<{ link: string }>(`/api/admin/cuentas/${enc(user_id)}/enlace-contrasena`)
    return r.link
  }
}

const enc = encodeURIComponent
const REPO: Mensajes = {
  INVALID: 'Pega la dirección tal como sale al escribir git remote get-url origin.',
  CONFLICT: 'Ese repositorio ya está vinculado a otro proyecto.',
  FORBIDDEN: 'Solo quien lleva el proyecto puede cambiar sus repositorios.',
}
const TITULAR: Mensajes = { FORBIDDEN: 'Solo quien lleva el proyecto puede cambiar esto.' }
const ACCESO: Mensajes = {
  INVALID: 'Revisa el correo: tiene que ser el de una persona con cuenta.',
  FORBIDDEN: 'Solo quien lleva el proyecto puede dar o quitar acceso. Lo del cerebro personal no se comparte.',
}
const ENLACE: Mensajes = {
  INVALID: 'No se puede crear ese enlace.',
  FORBIDDEN: 'Solo puedes leer este documento: no puedes enlazarlo.',
}
const PROPUESTA: Mensajes = { NOT_FOUND: 'Esta propuesta ya no está: puede que otra persona la haya decidido.' }