// Mundo de partida de los escenarios: Alba (administradora y dueña), Bea y Carlos (invitadas por Alba),
// y los proyectos Atlas y Boreal de Alba. Todo se crea por la interfaz pública.
import { expect } from 'vitest'
import type { Document, DocType, NewMcpKey, Permission, Project } from '../../../src/dominio/tipos.js'
import { Agente, Navegador, type Respuesta } from './clientes.js'
import { montar, type Montaje } from './montar.js'

export const CONTRASENAS = { alba: 'alba-clave-larga-1', bea: 'bea-clave-larga-22', carlos: 'carlos-clave-larga-3' }

export function esperar(r: Respuesta, status: number): any {
  expect(r.status, `${r.status} ${r.texto}`).toBe(status)
  return r.body
}

/** Saca el secreto de un enlace de invitación o de cambio de contraseña (va después de «#…=»). */
export function secretoDe(enlace: string): string {
  const m = /#(?:invitacion|cambio)=([^&]+)$/.exec(enlace)
  if (!m?.[1]) throw new Error(`enlace sin secreto: ${enlace}`)
  return m[1]
}

export async function entrar(m: Montaje, email: string, password: string): Promise<Navegador> {
  const n = new Navegador(m.app)
  esperar(await n.post('/api/sesion', { email, password }), 200)
  return n
}

export async function invitarYRegistrar(m: Montaje, admin: Navegador, email: string, nombre: string, password: string): Promise<Navegador> {
  const inv = esperar(await admin.post('/api/admin/invitaciones', { email }), 201)
  const n = new Navegador(m.app)
  esperar(await n.post('/api/registro', { token: secretoDe(inv.link), display_name: nombre, password }), 201)
  return n
}

export async function crearProyecto(n: Navegador, name: string): Promise<string> {
  const p: Project = esperar(await n.post('/api/proyectos', { name }), 201)
  return p.project_id
}

export async function personal(n: Navegador): Promise<string> {
  const ps: Project[] = esperar(await n.get('/api/proyectos'), 200)
  const p = ps.find((x) => x.kind === 'personal')
  if (!p) throw new Error('sin cerebro personal')
  return p.project_id
}

export async function yo(n: Navegador): Promise<string> {
  return esperar(await n.get('/api/sesion'), 200).user_id
}

export async function crearDoc(n: Navegador, project_id: string, type: DocType, title: string, body: string, tags: string[] = []): Promise<Document> {
  return esperar(await n.post('/api/documentos', { project_id, type, title, body, tags }), 201)
}

export async function darProyecto(dueno: Navegador, project_id: string, email: string, permission: Permission): Promise<void> {
  esperar(await dueno.put(`/api/proyectos/${project_id}/accesos`, { email, permission }), 200)
}

export async function enlazar(n: Navegador, from_document_id: string, to_document_id: string, type: string): Promise<void> {
  esperar(await n.post('/api/enlaces', { from_document_id, to_document_id, type }), 200)
}

export async function crearClave(n: Navegador, name: string, project_ids: string[], permission: Permission): Promise<NewMcpKey> {
  return esperar(await n.post('/api/claves', { name, project_ids, permission }), 201)
}

export async function proyectosVisibles(n: Navegador): Promise<string[]> {
  const ps: Project[] = esperar(await n.get('/api/proyectos'), 200)
  return ps.map((p) => p.project_id)
}

export async function agenteDe(m: Montaje, n: Navegador, permission: Permission, project_ids?: string[]): Promise<Agente> {
  const ids = project_ids ?? (await proyectosVisibles(n))
  const clave = await crearClave(n, `agente-${permission}`, ids, permission)
  return new Agente(m.app, clave.secret)
}

export async function buscar(n: Navegador, q: string, extra = ''): Promise<string[]> {
  const r = esperar(await n.get(`/api/buscar?q=${encodeURIComponent(q)}${extra}`), 200)
  return r.results.map((x: { document: { document_id: string } }) => x.document.document_id)
}

export interface Mundo extends Montaje {
  alba: Navegador
  bea: Navegador
  carlos: Navegador
  atlas: string
  boreal: string
}

export async function crearMundo(): Promise<Mundo> {
  const m = await montar()
  await m.app.console.createAdmin({ email: 'alba@ejemplo.es', display_name: 'Alba', password: CONTRASENAS.alba })
  const alba = await entrar(m, 'alba@ejemplo.es', CONTRASENAS.alba)
  const bea = await invitarYRegistrar(m, alba, 'bea@ejemplo.es', 'Bea', CONTRASENAS.bea)
  const carlos = await invitarYRegistrar(m, alba, 'carlos@ejemplo.es', 'Carlos', CONTRASENAS.carlos)
  const atlas = await crearProyecto(alba, 'Atlas')
  const boreal = await crearProyecto(alba, 'Boreal')
  return { ...m, alba, bea, carlos, atlas, boreal }
}
