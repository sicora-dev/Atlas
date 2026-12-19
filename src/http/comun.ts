// Piezas comunes de las rutas web: contexto, actor de la sesión, cookie y lectura de cuerpos.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type { z } from 'zod'
import { actorDeSesion, type Actor } from '../acceso/acceso.js'
import { ErrorApi } from '../dominio/errores.js'
import type { Clock, Database, Embedder, ErrorCode } from '../dominio/tipos.js'

export interface Contexto {
  db: Database
  clock: Clock
  embedder: Embedder
  publicOrigin: string
  webDir?: string // web compilada (dist/web); sin ella no se sirve web
  kitDir?: string // carpeta kit/ (gancho y plugin, D15); se sirve en /kit/
}
export type Registrar = (app: FastifyInstance, ctx: Contexto) => void | Promise<void>

export const COOKIE_SESION = 'cb_sesion'
export const ESTADO_HTTP: Record<ErrorCode, number> = {
  UNAUTHENTICATED: 401,
  NOT_FOUND: 404,
  FORBIDDEN: 403,
  CONFLICT: 409,
  INVALID: 400,
  INVALID_LINK: 400,
  INTERNAL: 500,
}

/** Actor de la cookie, comprobado en la base en cada llamada (D6a). Sin sesión válida: 401. */
export async function actorWeb(ctx: Contexto, req: FastifyRequest): Promise<Actor> {
  const actor = await actorDeSesion(ctx.db, req.cookies[COOKIE_SESION])
  if (!actor) throw new ErrorApi('UNAUTHENTICATED')
  return actor
}

export function exigirAdmin(actor: Actor): void {
  if (actor.role !== 'admin') throw new ErrorApi('FORBIDDEN')
}

/** Valida un cuerpo o una consulta con zod; si no cumple, 400 INVALID. */
export function leer<T>(esquema: z.ZodType<T>, datos: unknown): T {
  const r = esquema.safeParse(datos ?? {})
  if (!r.success) throw new ErrorApi('INVALID')
  return r.data
}

/** Cookie de sesión: httpOnly, Secure y SameSite=Lax (D6g). Sin caducidad: dura lo que la sesión del navegador. */
export function ponerCookie(reply: FastifyReply, token: string): void {
  reply.setCookie(COOKIE_SESION, token, { path: '/', httpOnly: true, secure: true, sameSite: 'lax' })
}

export function quitarCookie(reply: FastifyReply): void {
  reply.clearCookie(COOKIE_SESION, { path: '/', httpOnly: true, secure: true, sameSite: 'lax' })
}
