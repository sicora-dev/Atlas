// Servidor MCP (D13, D15, D16; PLAN-V1 §5): POST /mcp con la clave personal `Authorization: Bearer cb_…`.
// SDK oficial v2 en modo stateless: cada petición crea su McpServer con las instrucciones, los prompts y las
// herramientas que permite la clave. Cada llamada vuelve a comprobar la clave en la base (D6a).
import { createMcpHandler, McpServer } from '@modelcontextprotocol/server'
import type { FastifyInstance } from 'fastify'
import type { z } from 'zod'
import { actorDeClave, clavePermiteEscribir, type Actor } from '../acceso/acceso.js'
import { ErrorApi } from '../dominio/errores.js'
import type { ErrorCode, McpToolName, McpWriteTool } from '../dominio/tipos.js'
import type { Contexto, Registrar } from '../http/comun.js'
import { CUANDO, INSTRUCCIONES, PROMPTS } from './instrucciones.js'

/** Herramientas que una clave de solo lectura no ve en tools/list y no puede usar (tipos.ts → McpWriteTool). */
export const ESCRITURA: ReadonlySet<string> = new Set<McpWriteTool>([
  'document_create', 'document_update', 'link_create', 'link_remove', 'memory_mark_used',
  'consolidation_propose', 'session_start', 'episode_save', 'trail_add', 'session_end',
])

// Las herramientas operan dentro de Atlas. Las anotaciones describen efectos, no permisos.
const LECTURA = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
const ADICION = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }
const CAMBIO_UNICO = { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false }

const ANOTACIONES = {
  project_list: LECTURA,
  project_resolve: LECTURA,
  document_search: LECTURA,
  document_get: ADICION, // Cada lectura añade un uso que influye en la activación.
  graph_neighbors: LECTURA,
  association_suggest: LECTURA,
  context_get: LECTURA,
  document_create: ADICION,
  document_update: CAMBIO_UNICO, // Repetir la misma revision_id da CONFLICT sin volver a editar.
  link_create: { ...ADICION, idempotentHint: true },
  link_remove: CAMBIO_UNICO,
  memory_mark_used: ADICION,
  consolidation_propose: ADICION,
  session_start: ADICION,
  episode_save: { ...ADICION, destructiveHint: true }, // Puede reemplazar el episodio del mismo tema.
  trail_add: ADICION,
  session_end: { ...ADICION, destructiveHint: true }, // Cierra la sesión y añade el resumen en cada llamada.
} satisfies Record<McpToolName, typeof LECTURA>

/** Lo que necesita cada grupo de herramientas para una petición: la app, quién llama y si se está listando. */
export interface PeticionMcp {
  ctx: Contexto
  actor: Actor
  listar: boolean // true salvo en tools/call: con clave de lectura, las de escritura no se registran
}
export type RegistrarHerramientas = (servidor: McpServer, p: PeticionMcp) => void

/** Registra una herramienta con su «Cuándo usarla» y traduce los errores de dominio a `isError` + `{ error }`. */
export function herramienta<E extends z.ZodObject>(
  servidor: McpServer,
  p: PeticionMcp,
  nombre: McpToolName,
  esquema: E,
  hacer: (args: z.infer<E>) => Promise<object>,
): void {
  const escribe = ESCRITURA.has(nombre)
  if (escribe && p.listar && !clavePermiteEscribir(p.actor)) return
  const opciones = { description: CUANDO[nombre], inputSchema: esquema as z.ZodObject, annotations: ANOTACIONES[nombre] }
  servidor.registerTool(nombre, opciones, async (args: Record<string, unknown>) => {
    try {
      // Clave de solo lectura: FORBIDDEN antes de mirar si algo existe (D13; E13).
      if (escribe && !clavePermiteEscribir(p.actor)) throw new ErrorApi('FORBIDDEN')
      const datos = (await hacer(args as z.infer<E>)) as Record<string, unknown>
      return { content: [{ type: 'text' as const, text: JSON.stringify(datos) }], structuredContent: datos }
    } catch (e) {
      const error: ErrorCode = e instanceof ErrorApi ? e.code : 'INTERNAL'
      return { isError: true, content: [{ type: 'text' as const, text: JSON.stringify({ error }) }], structuredContent: { error } }
    }
  })
}

export function crearServidorMcp(p: PeticionMcp, grupos: RegistrarHerramientas[]): McpServer {
  const servidor = new McpServer({ name: 'atlas', version: '1.0.0' }, { instructions: INSTRUCCIONES })
  for (const pr of PROMPTS) {
    servidor.registerPrompt(pr.nombre, { description: pr.descripcion }, async () => ({
      messages: [{ role: 'user' as const, content: { type: 'text' as const, text: pr.texto } }],
    }))
  }
  for (const registrar of grupos) registrar(servidor, p)
  return servidor
}

const CABECERAS = ['content-type', 'accept', 'mcp-protocol-version', 'mcp-session-id', 'last-event-id']

/** Monta /mcp con los grupos de herramientas dados (app.ts los pasa en orden). */
export function registrarMcp(grupos: RegistrarHerramientas[]): Registrar {
  return (app: FastifyInstance, ctx: Contexto) => {
    const manejador = createMcpHandler((rc) => crearServidorMcp(rc.authInfo?.extra?.peticion as PeticionMcp, grupos), { legacy: 'stateless' })
    app.register(async (mcp) => {
      // El SDK lee el cuerpo tal cual: aquí no se interpreta como JSON.
      mcp.removeAllContentTypeParsers()
      mcp.addContentTypeParser('*', { parseAs: 'string' }, (_req, cuerpo, hecho) => hecho(null, cuerpo))
      mcp.all('/mcp', async (req, reply) => {
        // Un navegador de otra web no puede usar la clave de nadie (protección contra DNS rebinding del estándar MCP).
        const origen = req.headers.origin
        if (origen !== undefined && origen !== ctx.publicOrigin) return reply.code(403).send({ error: 'FORBIDDEN' })
        const actor = await actorDeClave(ctx.db, req.headers.authorization, ctx.clock())
        if (!actor) return reply.code(401).header('www-authenticate', 'Bearer').send({ error: 'UNAUTHENTICATED' })
        const cuerpo = typeof req.body === 'string' ? req.body : ''
        let metodo: unknown
        try {
          metodo = (JSON.parse(cuerpo) as { method?: unknown }).method
        } catch {
          metodo = undefined
        }
        const cabeceras = new Headers()
        for (const nombre of CABECERAS) {
          const valor = req.headers[nombre]
          if (typeof valor === 'string') cabeceras.set(nombre, valor)
        }
        const peticion = new Request(`${ctx.publicOrigin}/mcp`, { method: req.method, headers: cabeceras, body: req.method === 'POST' ? cuerpo : undefined })
        const p: PeticionMcp = { ctx, actor, listar: metodo !== 'tools/call' }
        const r = await manejador.fetch(peticion, { authInfo: { token: 'oculta', clientId: actor.key_id ?? '', scopes: [], extra: { peticion: p } } })
        reply.code(r.status)
        r.headers.forEach((valor, nombre) => {
          reply.header(nombre, valor)
        })
        return reply.send(await r.text())
      })
    })
  }
}
