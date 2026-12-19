// Rutas web de la bandeja de consolidación (PLAN-V1 §4): listar, confirmar con cambios y descartar.
import { z } from 'zod'
import { bandeja, confirmarPropuesta, descartarPropuesta } from '../dominio/propuestas.js'
import { actorWeb, leer, type Registrar } from './comun.js'

const Id = z.object({ id: z.string() })
const Cambios = z.object({ title: z.string().optional(), body: z.string().optional(), tags: z.array(z.string()).optional() })

export const registrarPropuestas: Registrar = (app, ctx) => {
  app.get('/api/propuestas', async (req) => bandeja(ctx.db, await actorWeb(ctx, req)))

  app.post('/api/propuestas/:id/confirmar', async (req, reply) => {
    const actor = await actorWeb(ctx, req)
    const documento = await confirmarPropuesta(ctx.db, actor, ctx.clock(), leer(Id, req.params).id, leer(Cambios, req.body ?? {}))
    return reply.code(201).send(documento)
  })

  app.post('/api/propuestas/:id/descartar', async (req, reply) => {
    await descartarPropuesta(ctx.db, await actorWeb(ctx, req), ctx.clock(), leer(Id, req.params).id)
    return reply.code(204).send()
  })
}
