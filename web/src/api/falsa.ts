// Implementación falsa de la API, en memoria, con los datos de web/src/ejemplo/.
// Sirve para diseñar y para las capturas sin servidor (`?falsa=1`).
// `quiet` es interno: solo baja en el orden lo poco usado; nunca se oculta ni sale en la API (D8).
// Sirve para diseñar y probar la web sin servidor. Simula espera de red y, con
// `?simular=cargando|vacio|error|sinpermiso|conflicto` en la dirección, los estados de cada pantalla.
// `conflicto` solo afecta a guardar un documento: simula que otra persona lo cambió antes.
import type { Api } from './index'
import {
  ApiError, type AccountRow, type DocLink, type Document, type DocumentChanges, type DocumentRef,
  type DocumentSummary, type DocType, type GraphFilters, type GraphScene, type Grant, type Invitation, type LinkType,
  type AgentClient, type AgentSession, type ConnectionStep, type McpKey, type NewMcpKey, type Permission, type Project, type Proposal, type SearchFilters,
  type SearchResult, type Suggestion, type User,
} from './tipos'
import {
  ACCESOS_DOCUMENTO, ACCESOS_PROYECTO, CLAVES, CUENTAS, DOCS, ENLACES, HEREDAN, INVITACIONES,
  PROPUESTAS, PROYECTOS, REPOSITORIOS, SESIONES, YO, type ProyectoEjemplo,
} from '../ejemplo/datos'
import { kitConexion as kitDelServidor } from '../../../src/dominio/kit'
import { ULTIMA_ADMIN } from './real'

type Simulacion = 'normal' | 'cargando' | 'vacio' | 'error' | 'sinpermiso' | 'conflicto'

function simulacion(): Simulacion {
  if (typeof location === 'undefined') return 'normal'
  const s = new URLSearchParams(location.search).get('simular')
  return s === 'cargando' || s === 'vacio' || s === 'error' || s === 'sinpermiso' || s === 'conflicto' ? s : 'normal'
}

const HOY = new Date('2026-12-18T12:00:00')
const haceDias = (d: number) => new Date(HOY.getTime() - d * 86400000).toISOString()

interface DocInterno {
  document_id: string
  project_id: string
  type: DocType
  title: string
  body: string
  tags: string[]
  pinned: boolean
  is_public: boolean
  quiet: boolean
  inherits_project: boolean
  author_id: string
  created_at: string
  updated_at: string
  revision: number
}

interface EnlaceInterno { from: string; to: string; type: LinkType }

export const normalizar = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

/** Ideas parecidas: imita la búsqueda por significado con un mapa pequeño de palabras afines. */
const AFINES: Record<string, string[]> = {
  caida: ['incidencia', 'despliegue', 'seguridad'],
  error: ['incidencia'],
  fallo: ['incidencia'],
  dinero: ['pagos', 'facturas', 'impuestos'],
  cobro: ['pagos', 'facturas'],
  impuesto: ['impuestos'],
  hacienda: ['impuestos', 'facturas'],
  movil: ['móvil', 'avisos'],
  telefono: ['móvil', 'avisos'],
  notificacion: ['avisos'],
  mensaje: ['avisos'],
  deshacer: ['despliegue', 'seguridad'],
  volver: ['despliegue', 'seguridad'],
  copia: ['seguridad', 'datos'],
  cliente: ['clientes', 'ventas'],
  horario: ['turnos', 'reservas'],
  trabajo: ['turnos', 'rutina', 'foco'],
  concentracion: ['foco', 'rutina'],
  entrega: ['reparto', 'despliegue'],
}

let siguienteId = 1000

export class ApiFalsa implements Api {
  private docs = new Map<string, DocInterno>()
  private enlaces: EnlaceInterno[] = []
  private proyectosList: ProyectoEjemplo[] = PROYECTOS.map((p) => ({ ...p }))
  private repos: Record<string, string[]> = Object.fromEntries(Object.entries(REPOSITORIOS).map(([k, v]) => [k, [...v]]))
  private accProy = structuredClone(ACCESOS_PROYECTO)
  private accDoc = structuredClone(ACCESOS_DOCUMENTO)
  private propuestasList: Proposal[] = structuredClone(PROPUESTAS)
  private clavesList: McpKey[] = structuredClone(CLAVES)
  private invitacionesList: Invitation[] = structuredClone(INVITACIONES)
  private cuentasList: AccountRow[] = structuredClone(CUENTAS)
  private conSesion = true

  constructor() {
    for (const [project_id, filas] of Object.entries(DOCS)) {
      const proyecto = PROYECTOS.find((p) => p.project_id === project_id)!
      for (const [id, type, title, tags, body, extra] of filas) {
        const days = extra?.days ?? 10
        this.docs.set(id, {
          document_id: id, project_id, type, title, body, tags,
          pinned: extra?.pinned ?? false, is_public: extra?.is_public ?? false, quiet: extra?.quiet ?? false,
          inherits_project: HEREDAN.has(id), author_id: proyecto.owner_id,
          created_at: haceDias(days + 20), updated_at: haceDias(days), revision: 1,
        })
      }
    }
    this.enlaces = ENLACES.map(([from, to, type]) => ({ from, to, type }))
  }

  // ——— utilidades ———
  private async espera<T>(valor: () => T, ms = 220, conSimulacion = true): Promise<T> {
    const sim = conSimulacion ? simulacion() : 'normal'
    if (sim === 'cargando') return new Promise(() => {})
    await new Promise((r) => setTimeout(r, ms))
    if (sim === 'error') throw new ApiError('NETWORK', 'No hay conexión con Atlas.')
    if (sim === 'sinpermiso') throw new ApiError('NOT_FOUND', 'No existe o ya no tienes acceso.')
    return valor()
  }
  private vacio(): boolean { return simulacion() === 'vacio' }
  private proyectoDe(id: string) {
    const p = this.proyectosList.find((x) => x.project_id === id)
    if (!p) throw new ApiError('NOT_FOUND', 'No existe o ya no tienes acceso.')
    return p
  }
  private doc(id: string) {
    const d = this.docs.get(id)
    if (!d) throw new ApiError('NOT_FOUND', 'No existe o ya no tienes acceso.')
    return d
  }
  private acceso(p: ProyectoEjemplo): 'owner' | Permission { return p.owner_id === YO ? 'owner' : (p.grant ?? 'read') }
  private nombre(user_id: string) { return this.cuentasList.find((c) => c.user_id === user_id)?.display_name ?? 'Alguien' }
  private ref(d: DocInterno): DocumentRef {
    return { document_id: d.document_id, project_id: d.project_id, project_name: this.proyectoDe(d.project_id).name, type: d.type, title: d.title }
  }
  private resumen(d: DocInterno): DocumentSummary {
    return { document_id: d.document_id, project_id: d.project_id, type: d.type, title: d.title, tags: d.tags, pinned: d.pinned, is_public: d.is_public, updated_at: d.updated_at }
  }
  private proyectoPublico(p: ProyectoEjemplo): Project {
    const docs = [...this.docs.values()].filter((d) => d.project_id === p.project_id)
    const ultimo = docs.map((d) => d.updated_at).sort().at(-1) ?? haceDias(0)
    return {
      project_id: p.project_id, name: p.name, kind: p.kind, owner_id: p.owner_id, owner_name: this.nombre(p.owner_id),
      my_access: this.acceso(p), visible_count: docs.length, updated_at: ultimo, repositories: [...(this.repos[p.project_id] ?? [])],
    }
  }
  private completo(d: DocInterno): Document {
    const p = this.proyectoDe(d.project_id)
    const acc = this.acceso(p)
    const links: DocLink[] = []
    for (const e of this.enlaces) {
      if (e.from === d.document_id && this.docs.has(e.to)) links.push({ from_document_id: e.from, to_document_id: e.to, type: e.type, other: this.ref(this.docs.get(e.to)!), direction: 'out' })
      else if (e.to === d.document_id && this.docs.has(e.from)) links.push({ from_document_id: e.from, to_document_id: e.to, type: e.type, other: this.ref(this.docs.get(e.from)!), direction: 'in' })
    }
    const sources = this.enlaces.filter((e) => e.from === d.document_id && e.type === 'se_basa_en').map((e) => this.ref(this.doc(e.to)))
    return {
      ...this.resumen(d), body: d.body, author_id: d.author_id, author_name: this.nombre(d.author_id),
      created_at: d.created_at, revision_id: `r${d.revision}`, inherits_project: d.inherits_project,
      can_write: acc !== 'read', is_owner: acc === 'owner', project_kind: p.kind, project_name: p.name, links, sources, indexed: true,
    }
  }
  private grants(lista: { user_id: string; permission: Permission }[] | undefined, via: Grant['via']): Grant[] {
    return (lista ?? []).map((g) => {
      const c = this.cuentasList.find((x) => x.user_id === g.user_id)!
      return { user_id: g.user_id, display_name: c.display_name, email: c.email, permission: g.permission, via }
    })
  }
  private usuarioPorCorreo(email: string) {
    const c = this.cuentasList.find((x) => x.email === email.trim().toLowerCase() && x.status === 'active')
    // Mismo mensaje exista o no la cuenta: no se revela quién está dado de alta.
    if (!c) throw new ApiError('INVALID', 'Revisa el correo: tiene que ser el de una persona con cuenta.')
    return c
  }

  // ——— cuenta ———
  sesion(): Promise<User | null> {
    // La sesión no se simula: así se ven los estados de cada pantalla sin salir a «Entrar».
    return this.espera(() => (this.conSesion ? this.cuentasList.find((c) => c.user_id === YO)! : null), 80, false)
  }
  entrar(email: string, password: string): Promise<User> {
    return this.espera(() => {
      if (!email.includes('@') || password.length < 1 || password === 'mal') throw new ApiError('UNAUTHENTICATED', 'El correo o la contraseña no son correctos.')
      this.conSesion = true
      return this.cuentasList.find((c) => c.user_id === YO)!
    }, 400)
  }
  salir(): Promise<void> { return this.espera(() => { this.conSesion = false }) }
  invitacion(token: string): Promise<{ email: string; expires_at: string }> {
    return this.espera(() => {
      if (token === 'caducada') throw new ApiError('INVALID_LINK', 'Este enlace ya no sirve.')
      return { email: 'eva@ejemplo.es', expires_at: '2026-12-20T12:00:00' }
    })
  }
  aceptarInvitacion(_t: string, display_name: string, password: string): Promise<User> {
    return this.espera(() => {
      if (password.length < 8) throw new ApiError('INVALID', 'Revisa los datos: el nombre, de 1 a 80 caracteres, y la contraseña, de 8 a 200.')
      return { user_id: 'u-eva', email: 'eva@ejemplo.es', display_name, role: 'member', status: 'active' }
    }, 500)
  }
  cambiarContrasena(token: string, password: string): Promise<void> {
    return this.espera(() => {
      if (token === 'caducada') throw new ApiError('INVALID_LINK', 'Este enlace ya no sirve.')
      if (password.length < 8) throw new ApiError('INVALID', 'La contraseña necesita de 8 a 200 caracteres.')
    }, 500)
  }

  // ——— proyectos y documentos ———
  proyectos(): Promise<Project[]> {
    return this.espera(() => (this.vacio() ? this.proyectosList.filter((p) => p.kind === 'personal') : this.proyectosList).map((p) => {
      const pr = this.proyectoPublico(p)
      return this.vacio() ? { ...pr, visible_count: 0 } : pr
    }))
  }
  proyecto(id: string): Promise<Project> { return this.espera(() => this.proyectoPublico(this.proyectoDe(id))) }
  crearProyecto(name: string): Promise<Project> {
    return this.espera(() => {
      const limpio = name.trim()
      if (!limpio) throw new ApiError('INVALID', 'Ponle un nombre al proyecto.')
      const p: ProyectoEjemplo = { project_id: `p-${siguienteId++}`, name: limpio, kind: 'project', owner_id: YO }
      this.proyectosList.push(p)
      return this.proyectoPublico(p)
    })
  }
  vincularRepositorio(project_id: string, url: string): Promise<Project> {
    return this.espera(() => {
      const p = this.proyectoDe(project_id)
      if (this.acceso(p) !== 'owner') throw new ApiError('FORBIDDEN', 'Solo quien lleva el proyecto puede vincular repositorios.')
      const u = url.trim()
      if (!/^(git@[\w.-]+:[\w./-]+|https?:\/\/[\w.-]+\/[\w./-]+|ssh:\/\/[\w@.:/-]+)$/.test(u)) throw new ApiError('INVALID', 'Pega la dirección tal como sale al escribir git remote get-url origin.')
      const lista = (this.repos[project_id] ??= [])
      for (const [otro, urls] of Object.entries(this.repos)) if (otro !== project_id && urls.includes(u)) throw new ApiError('CONFLICT', 'Ese repositorio ya está vinculado a otro proyecto tuyo.')
      if (!lista.includes(u)) lista.push(u)
      return this.proyectoPublico(p)
    })
  }
  quitarRepositorio(project_id: string, url: string): Promise<Project> {
    return this.espera(() => {
      const p = this.proyectoDe(project_id)
      this.repos[project_id] = (this.repos[project_id] ?? []).filter((x) => x !== url)
      return this.proyectoPublico(p)
    })
  }
  documentos(project_id: string): Promise<DocumentSummary[]> {
    return this.espera(() => {
      this.proyectoDe(project_id)
      if (this.vacio()) return []
      return [...this.docs.values()].filter((d) => d.project_id === project_id).map((d) => this.resumen(d))
    })
  }
  documento(id: string): Promise<Document> { return this.espera(() => this.completo(this.doc(id))) }
  crearDocumento(project_id: string, type: DocType, title: string, body: string, tags: string[]): Promise<Document> {
    return this.espera(() => {
      const p = this.proyectoDe(project_id)
      if (this.acceso(p) === 'read') throw new ApiError('FORBIDDEN', 'Solo puedes leer en este proyecto.')
      if (!title.trim()) throw new ApiError('INVALID', 'Ponle un título.')
      const d: DocInterno = {
        document_id: `d-${siguienteId++}`, project_id, type, title: title.trim(), body, tags,
        pinned: false, is_public: false, quiet: false, inherits_project: this.acceso(p) !== 'owner',
        author_id: YO, created_at: HOY.toISOString(), updated_at: HOY.toISOString(), revision: 1,
      }
      this.docs.set(d.document_id, d)
      return this.completo(d)
    })
  }
  guardarDocumento(id: string, revision_id: string, cambios: DocumentChanges): Promise<Document> {
    return this.espera(() => {
      const d = this.doc(id)
      if (simulacion() === 'conflicto' || revision_id !== `r${d.revision}`) throw new ApiError('CONFLICT', 'Alguien lo ha cambiado mientras lo editabas.')
      if (cambios.title !== undefined) d.title = cambios.title.trim() || d.title
      if (cambios.body !== undefined) d.body = cambios.body
      if (cambios.tags !== undefined) d.tags = cambios.tags
      d.revision++
      d.updated_at = HOY.toISOString()
      return this.completo(d)
    }, 350)
  }
  fijar(id: string, pinned: boolean) { return this.espera(() => { const d = this.doc(id); d.pinned = pinned; return this.completo(d) }) }
  publicar(id: string, is_public: boolean) { return this.espera(() => { const d = this.doc(id); d.is_public = is_public; return this.completo(d) }) }
  heredarProyecto(id: string, inherits: boolean) { return this.espera(() => { const d = this.doc(id); d.inherits_project = inherits; return this.completo(d) }) }
  marcarUso(id: string): Promise<void> { return this.espera(() => { this.doc(id).quiet = false }, 50) }

  // ——— acceso ———
  accesosDocumento(id: string): Promise<Grant[]> {
    return this.espera(() => {
      const d = this.doc(id)
      const directos = this.grants(this.accDoc[id], 'directo')
      const heredados = d.inherits_project ? this.grants(this.accProy[d.project_id], 'proyecto').filter((g) => !directos.some((x) => x.user_id === g.user_id)) : []
      return [...directos, ...heredados]
    })
  }
  accesosProyecto(id: string): Promise<Grant[]> { return this.espera(() => this.grants(this.accProy[id], 'proyecto')) }
  darAccesoDocumento(id: string, email: string, permission: Permission) {
    return this.espera(() => {
      const c = this.usuarioPorCorreo(email)
      const lista = (this.accDoc[id] ??= []).filter((g) => g.user_id !== c.user_id)
      lista.push({ user_id: c.user_id, permission }); this.accDoc[id] = lista
    }).then(() => this.accesosDocumento(id))
  }
  quitarAccesoDocumento(id: string, user_id: string) {
    return this.espera(() => { this.accDoc[id] = (this.accDoc[id] ?? []).filter((g) => g.user_id !== user_id) }).then(() => this.accesosDocumento(id))
  }
  darAccesoProyecto(id: string, email: string, permission: Permission) {
    return this.espera(() => {
      const c = this.usuarioPorCorreo(email)
      const lista = (this.accProy[id] ??= []).filter((g) => g.user_id !== c.user_id)
      lista.push({ user_id: c.user_id, permission }); this.accProy[id] = lista
    }).then(() => this.accesosProyecto(id))
  }
  quitarAccesoProyecto(id: string, user_id: string) {
    return this.espera(() => { this.accProy[id] = (this.accProy[id] ?? []).filter((g) => g.user_id !== user_id) }).then(() => this.accesosProyecto(id))
  }

  // ——— enlaces ———
  crearEnlace(from: string, to: string, type: LinkType) {
    return this.espera(() => {
      if (from === to) throw new ApiError('INVALID', 'Un documento no se puede enlazar consigo mismo.')
      this.doc(to)
      if (!this.enlaces.some((e) => e.from === from && e.to === to && e.type === type)) this.enlaces.push({ from, to, type })
      return this.completo(this.doc(from))
    })
  }
  quitarEnlace(from: string, to: string, type: LinkType) {
    return this.espera(() => {
      this.enlaces = this.enlaces.filter((e) => !(e.from === from && e.to === to && e.type === type))
      return this.completo(this.doc(from))
    })
  }
  sugerencias(id: string): Promise<Suggestion[]> {
    return this.espera(() => {
      if (this.vacio()) return []
      const d = this.doc(id)
      const vecinos = (x: string) => new Set(this.enlaces.flatMap((e) => (e.from === x ? [e.to] : e.to === x ? [e.from] : [])))
      const mios = vecinos(id)
      const salida: (Suggestion & { peso: number })[] = []
      for (const o of this.docs.values()) {
        if (o.project_id === d.project_id || mios.has(o.document_id)) continue
        const comunes = [...vecinos(o.document_id)].filter((v) => mios.has(v))
        const etiquetas = o.tags.filter((t) => d.tags.includes(t))
        if (comunes.length) {
          const v = this.doc(comunes[0]!)
          salida.push({ document: this.ref(o), reason: `Los dos están enlazados con «${v.title}».`, peso: 100 + comunes.length })
        } else if (etiquetas.length) {
          salida.push({ document: this.ref(o), reason: `Comparten ${etiquetas.length > 1 ? 'las etiquetas' : 'la etiqueta'} ${etiquetas.map((t) => `«${t}»`).join(' y ')}.`, peso: 10 + etiquetas.length })
        }
      }
      return salida.sort((a, b) => b.peso - a.peso || a.document.document_id.localeCompare(b.document.document_id)).slice(0, 5).map(({ document, reason }) => ({ document, reason }))
    }, 450)
  }
  confirmarSugerencia(from: string, to: string) { return this.crearEnlace(from, to, 'relaciona') }

  // ——— buscar y grafo ———
  buscar(q: string, filtros: SearchFilters): Promise<SearchResult[]> {
    return this.espera(() => {
      if (this.vacio()) return []
      const palabras = normalizar(q).split(/[^a-zñ0-9]+/).filter((w) => w.length > 2)
      if (!palabras.length) return []
      const afines = new Set(palabras.flatMap((w) => Object.entries(AFINES).filter(([k]) => w.startsWith(k.slice(0, 5))).flatMap(([, v]) => v)))
      const res: (SearchResult & { peso: number })[] = []
      for (const d of this.docs.values()) {
        if (filtros.project_ids?.length && !filtros.project_ids.includes(d.project_id)) continue
        if (filtros.types?.length && !filtros.types.includes(d.type)) continue
        const texto = normalizar(`${d.title} ${d.body} ${d.tags.join(' ')}`)
        const porPalabras = palabras.filter((w) => texto.includes(w)).length
        const porIdea = d.tags.filter((t) => afines.has(t)).length
        if (!porPalabras && !porIdea) continue
        const match = porPalabras && porIdea ? 'ambos' : porPalabras ? 'palabras' : 'significado'
        const i = palabras.map((w) => normalizar(d.body).indexOf(w)).find((x) => x >= 0) ?? 0
        const snippet = (i > 40 ? '…' : '') + d.body.slice(Math.max(0, i - 40), i + 140).replace(/\n+/g, ' ') + (d.body.length > i + 140 ? '…' : '')
        res.push({ document: this.ref(d), snippet, tags: d.tags, pinned: d.pinned, match, peso: (d.pinned ? 100 : 0) + porPalabras * 3 + porIdea - (d.quiet ? 2 : 0) })
      }
      return res.sort((a, b) => b.peso - a.peso).map(({ peso: _p, ...r }) => r)
    }, 300)
  }
  grafo(filtros: GraphFilters = {}): Promise<GraphScene> {
    return this.espera(() => {
      if (this.vacio()) return { nodes: [], edges: [], too_big: false }
      // Igual que el servidor: proyectos y tipos eligen los nodos; tipos de enlace y «solo cruces», solo los enlaces.
      const docs = [...this.docs.values()].filter((d) =>
        (!filtros.project_ids?.length || filtros.project_ids.includes(d.project_id)) && (!filtros.types?.length || filtros.types.includes(d.type)))
      // `?muchos=1`: imita una cuenta con miles de documentos. Sin elegir proyectos ni tipos pasa de 500 y el servidor no
      // manda nada; con tres proyectos o más, también (así se ve el aviso de «sigue siendo demasiado»).
      const muchos = typeof location !== 'undefined' && new URLSearchParams(location.search).has('muchos')
      if (muchos && ((!filtros.project_ids?.length && !filtros.types?.length) || (filtros.project_ids?.length ?? 0) >= 3)) return { nodes: [], edges: [], too_big: true }
      const ids = new Set(docs.map((d) => d.document_id))
      const edges = this.enlaces.filter((e) => ids.has(e.from) && ids.has(e.to)).map((e) => ({
        from_document_id: e.from, to_document_id: e.to, type: e.type,
        cross_project: this.docs.get(e.from)!.project_id !== this.docs.get(e.to)!.project_id,
      })).filter((e) => (!filtros.link_types?.length || filtros.link_types.includes(e.type)) && (!filtros.cross_only || e.cross_project))
      const grado = new Map<string, number>()
      for (const e of this.enlaces) { grado.set(e.from, (grado.get(e.from) ?? 0) + 1); grado.set(e.to, (grado.get(e.to) ?? 0) + 1) }
      const nodes = docs.map((d) => ({ document_id: d.document_id, project_id: d.project_id, project_name: this.proyectoDe(d.project_id).name, type: d.type, title: d.title, degree: grado.get(d.document_id) ?? 0, pinned: d.pinned }))
      return { nodes, edges, too_big: false }
    }, 350)
  }

  // ——— bandeja ———
  propuestas(): Promise<Proposal[]> { return this.espera(() => (this.vacio() ? [] : this.propuestasList.map((p) => ({ ...p })))) }
  confirmarPropuesta(id: string, cambios?: DocumentChanges): Promise<Document> {
    return this.espera(() => {
      const p = this.propuestasList.find((x) => x.proposal_id === id)
      if (!p) throw new ApiError('NOT_FOUND', 'Esta propuesta ya no está.')
      const d: DocInterno = {
        document_id: `d-${siguienteId++}`, project_id: p.project_id, type: p.type, title: cambios?.title ?? p.title,
        body: cambios?.body ?? p.body, tags: cambios?.tags ?? p.tags, pinned: false, is_public: false, quiet: false,
        inherits_project: true, author_id: YO, created_at: HOY.toISOString(), updated_at: HOY.toISOString(), revision: 1,
      }
      this.docs.set(d.document_id, d)
      for (const s of p.sources) this.enlaces.push({ from: d.document_id, to: s.document_id, type: 'se_basa_en' })
      this.propuestasList = this.propuestasList.filter((x) => x.proposal_id !== id)
      return this.completo(d)
    })
  }
  descartarPropuesta(id: string): Promise<void> {
    return this.espera(() => { this.propuestasList = this.propuestasList.filter((x) => x.proposal_id !== id) })
  }

  // ——— rastro de sesiones ———
  sesiones(): Promise<AgentSession[]> {
    return this.espera(() => (this.vacio() ? [] : SESIONES.map((s) => ({
      ...s,
      project_name: s.project_id ? this.proyectoDe(s.project_id).name : null,
      project_lost: s.project_lost === true,
      end_reason: s.ended_at ? s.end_reason ?? null : null,
      episodes: s.episodios.filter((id) => this.docs.has(id)).map((id) => this.ref(this.doc(id))),
    })).map(({ episodios: _e, ...s }) => s)))
  }

  // ——— agentes ———
  direccionMcp(): string { return typeof location === 'undefined' ? 'https://cerebro.ejemplo.es/mcp' : `${location.origin}/mcp` }
  kitConexion(cliente: AgentClient): Promise<ConnectionStep[]> {
    // Los mismos pasos que da el servidor (src/dominio/kit.ts): ni en las capturas se escriben a mano.
    const origen = typeof location === 'undefined' ? 'https://cerebro.ejemplo.es' : location.origin
    return this.espera(() => kitDelServidor(cliente, origen))
  }
  claves(): Promise<McpKey[]> { return this.espera(() => (this.vacio() ? [] : this.clavesList.map((k) => ({ ...k })))) }
  crearClave(name: string, project_ids: string[], permission: Permission): Promise<NewMcpKey> {
    return this.espera(() => {
      if (!name.trim()) throw new ApiError('INVALID', 'Ponle un nombre para reconocerla, por ejemplo «Hermes del portátil».')
      if (!project_ids.length) throw new ApiError('INVALID', 'Elige al menos un proyecto.')
      const key: McpKey = { key_id: `k-${siguienteId++}`, name: name.trim(), project_ids, permission, created_at: HOY.toISOString().slice(0, 10), last_used_at: null, revoked_at: null }
      this.clavesList.unshift(key)
      return { key, secret: 'cb_live_7Hq2xN9vR4mKp8sW3tYz6aB1cD5eF0gJ' }
    }, 400)
  }
  revocarClave(id: string): Promise<McpKey> {
    return this.espera(() => {
      const k = this.clavesList.find((x) => x.key_id === id)
      if (!k) throw new ApiError('NOT_FOUND', 'Esta clave ya no está.')
      k.revoked_at = HOY.toISOString().slice(0, 10)
      return { ...k }
    })
  }

  // ——— administración ———
  invitaciones(): Promise<Invitation[]> { return this.espera(() => (this.vacio() ? [] : this.invitacionesList.map((i) => ({ ...i })))) }
  crearInvitacion(email: string): Promise<{ invitation: Invitation; link: string }> {
    return this.espera(() => {
      const e = email.trim().toLowerCase()
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) throw new ApiError('INVALID', 'Revisa el correo.')
      const inv: Invitation = { invitation_id: `i-${siguienteId++}`, email: e, created_at: HOY.toISOString(), expires_at: new Date(HOY.getTime() + 72 * 3600000).toISOString(), status: 'pendiente' }
      this.invitacionesList.unshift(inv)
      return { invitation: inv, link: `${typeof location === 'undefined' ? '' : location.origin}/entrar#invitacion=Zm9vYmFyLXNlY3JldG8tZGUtdW4tdXNv` }
    })
  }
  cancelarInvitacion(id: string): Promise<Invitation> {
    return this.espera(() => {
      const i = this.invitacionesList.find((x) => x.invitation_id === id)!
      i.status = 'cancelada'
      return { ...i }
    })
  }
  cuentas(): Promise<AccountRow[]> { return this.espera(() => this.cuentasList.map((c) => ({ ...c }))) }
  inhabilitarCuenta(user_id: string, disabled: boolean): Promise<AccountRow> {
    return this.espera(() => {
      const c = this.cuentasList.find((x) => x.user_id === user_id)!
      if (c.user_id === YO && disabled) throw new ApiError('INVALID', ULTIMA_ADMIN)
      c.status = disabled ? 'disabled' : 'active'
      return { ...c }
    })
  }
  enlaceCambioContrasena(user_id: string): Promise<string> {
    return this.espera(() => { this.cuentasList.find((x) => x.user_id === user_id)!; return `${typeof location === 'undefined' ? '' : location.origin}/entrar#cambio=Y2FtYmlvLWRlLWNvbnRyYXNlbmE` })
  }
}