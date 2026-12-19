// crearApp (tipos.ts → CrearApp): abre la base, aplica migraciones y monta Fastify con las rutas de cada módulo.
import cookie from '@fastify/cookie'
import Fastify, { type FastifyError } from 'fastify'
import { abrirBaseDatos } from './bd/conexion.js'
import { aplicarMigraciones } from './bd/migraciones.js'
import { crearAdministrador, enlaceCambioContrasena, enlaceDe, normalizarCorreo } from './cuentas/cuentas.js'
import { ErrorApi } from './dominio/errores.js'
import { indexarPendientes } from './dominio/significado.js'
import type { BrainApp, CrearApp } from './dominio/tipos.js'
import { ESTADO_HTTP, type Contexto, type Registrar } from './http/comun.js'
import { registrarBusqueda } from './http/busqueda.js'
import { registrarClaves } from './http/claves.js'
import { registrarCuenta } from './http/cuenta.js'
import { registrarDocumentos } from './http/documentos.js'
import { registrarEnlaces } from './http/enlaces.js'
import { registrarGrafo } from './http/grafo.js'
import { registrarProyectos } from './http/proyectos.js'
import { registrarPropuestas } from './http/propuestas.js'
import { registrarSugerencias } from './http/sugerencias.js'
import { reescribirKitAnterior, registrarWeb } from './http/web.js'
import { registrarEscritura } from './mcp/escritura.js'
import { registrarLectura } from './mcp/lectura.js'
import { registrarMcp } from './mcp/servidor.js'
import { registrarSesiones } from './mcp/sesiones.js'

/** Módulos de rutas, en orden. Cada ficha que añade rutas añade aquí su línea. */
const RUTAS: Registrar[] = [registrarCuenta, registrarProyectos, registrarDocumentos, registrarEnlaces, registrarBusqueda, registrarGrafo, registrarPropuestas, registrarSugerencias, registrarClaves, registrarMcp([registrarLectura, registrarEscritura, registrarSesiones]), registrarWeb]

export const crearApp: CrearApp = async (opciones) => {
  const clock = opciones.clock ?? (() => new Date())
  const db = await abrirBaseDatos(opciones.database)
  await aplicarMigraciones(db, clock())
  const ctx: Contexto = {
    db, clock, embedder: opciones.embedder, publicOrigin: opciones.publicOrigin.replace(/\/+$/, ''), webDir: opciones.webDir, kitDir: opciones.kitDir,
  }

  // Las direcciones del kit de antes de Atlas sirven los archivos de las nuevas (B6): se cambian antes de buscar la ruta.
  const http = Fastify({ logger: false, bodyLimit: 1024 * 1024, rewriteUrl: (req) => reescribirKitAnterior(req.url ?? '/') })
  await http.register(cookie)
  // Nada de caché de contenido entre cuentas (PLAN.md §2.4).
  http.addHook('onSend', async (_req, reply, payload) => {
    reply.header('cache-control', 'no-store')
    return payload
  })
  http.setErrorHandler((error: FastifyError | ErrorApi, _req, reply) => {
    if (error instanceof ErrorApi) return reply.code(ESTADO_HTTP[error.code]).send(error.mensaje === undefined ? { error: error.code } : { error: error.code, message: error.mensaje })
    const estado = (error as FastifyError).statusCode
    if (estado === 413) return reply.code(413).send({ error: 'INVALID' })
    if (estado !== undefined && estado >= 400 && estado < 500) return reply.code(400).send({ error: 'INVALID' })
    return reply.code(500).send({ error: 'INTERNAL' })
  })
  http.setNotFoundHandler((_req, reply) => reply.code(404).send({ error: 'NOT_FOUND' }))
  // Indexado por significado (D9): uno cada vez; tras cada escritura correcta, en segundo plano (salvo autoIndex: false).
  let indexando: Promise<number> | null = null
  const indexPending = (): Promise<number> => {
    indexando ??= indexarPendientes(db, opciones.embedder).finally(() => {
      indexando = null
    })
    return indexando
  }
  if (opciones.autoIndex !== false) {
    http.addHook('onResponse', async (req, reply) => {
      if (req.method !== 'GET' && reply.statusCode < 400) void indexPending().catch(() => 0)
    })
  }
  for (const registrar of RUTAS) await registrar(http, ctx)

  const app: BrainApp = {
    http,
    db,
    console: {
      createAdmin: (datos) => crearAdministrador(db, clock(), datos),
      passwordLink: async (email) => {
        const filas = await db.query<{ id: string }>('SELECT id FROM users WHERE email = $1', [normalizarCorreo(email)])
        const id = filas[0]?.id
        if (!id) throw new Error('No hay ninguna cuenta con ese correo')
        const { secreto } = await enlaceCambioContrasena(db, clock(), id, null)
        return enlaceDe(ctx.publicOrigin, 'cambio_contrasena', secreto)
      },
    },
    indexPending,
    close: async () => {
      await http.close()
      await indexando?.catch(() => 0)
      await db.close()
    },
  }
  return app
}
