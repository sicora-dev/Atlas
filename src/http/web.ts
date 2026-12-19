// Lo que necesita la web del diseñador del servidor (PLAN-V1 §4, docs/diseno/CONTRATO-API.md): el kit de conexión,
// el rastro privado de sesiones, los archivos del kit en /kit/ y la web compilada (dist/web) desde el mismo proceso.
import { existsSync, realpathSync } from 'node:fs'
import { join, resolve } from 'node:path'
import fastifyStatic from '@fastify/static'
import { z } from 'zod'
import { kitConexion } from '../dominio/kit.js'
import { listarSesiones } from '../dominio/sesiones.js'
import { actorWeb, leer, type Registrar } from './comun.js'

// `claude-code` es sinónimo de `claude_code`, que sigue siendo el nombre canónico (encargo B3, 9).
const Cliente = z.object({ cliente: z.enum(['hermes', 'claude_code', 'claude-code']) })
/** Direcciones del kit de antes de Atlas (B6): sirven los mismos archivos que las nuevas, para quien siga una guía vieja. */
const KIT_ANTERIOR: ReadonlyMap<string, string> = new Map([
  ['/kit/claude-code/cerebro-gancho.mjs', '/kit/claude-code/atlas-gancho.mjs'],
  ['/kit/hermes/cerebro/__init__.py', '/kit/hermes/atlas/__init__.py'],
  ['/kit/hermes/cerebro/plugin.yaml', '/kit/hermes/atlas/plugin.yaml'],
])

/** Cambia una dirección del kit de antes por la nueva, con su consulta si la lleva; las demás no cambian (app.ts, rewriteUrl). */
export function reescribirKitAnterior(url: string): string {
  const corte = url.indexOf('?')
  const ruta = corte < 0 ? url : url.slice(0, corte)
  const nueva = KIT_ANTERIOR.get(ruta)
  return nueva === undefined ? url : nueva + (corte < 0 ? '' : url.slice(corte))
}

/** Rutas que nunca devuelven la web: si no existen, 404 con el cuerpo de siempre. */
const NO_WEB = /^\/(api|mcp|kit)(\/|$)/

export const registrarWeb: Registrar = async (app, ctx) => {
  app.get('/api/kit/:cliente', async (req) => {
    await actorWeb(ctx, req)
    const cliente = leer(Cliente, req.params).cliente
    return kitConexion(cliente === 'claude-code' ? 'claude_code' : cliente, ctx.publicOrigin)
  })

  app.get('/api/sesiones', async (req) => listarSesiones(ctx.db, await actorWeb(ctx, req)))

  if (ctx.kitDir && existsSync(ctx.kitDir)) {
    // /kit/ no sigue enlaces simbólicos (revisión B2, m4): sirve una ruta solo si su ruta real es la que se pide.
    const raiz = realpathSync(ctx.kitDir)
    const sinEnlaces = (ruta: string): boolean => {
      try {
        return realpathSync(join(raiz, ruta)) === resolve(raiz, `.${ruta}`)
      } catch {
        return false
      }
    }
    await app.register(fastifyStatic, { root: raiz, prefix: '/kit/', decorateReply: false, dotfiles: 'deny', index: false, allowedPath: sinEnlaces })
  }

  const webDir = ctx.webDir
  if (webDir && existsSync(join(webDir, 'index.html'))) {
    await app.register(fastifyStatic, { root: webDir, prefix: '/', wildcard: false, index: ['index.html'] })
    // La web decide sus rutas en el navegador: cualquier otra dirección que no sea de la API devuelve index.html.
    app.get('/*', async (req, reply) => {
      if (NO_WEB.test(req.url)) return reply.code(404).send({ error: 'NOT_FOUND' })
      return reply.type('text/html; charset=utf-8').sendFile('index.html', webDir)
    })
  }
}
