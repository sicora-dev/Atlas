// Rutas web de claves MCP (PLAN-V1 §4, pantalla «Conectar agentes»): listar, crear (el secreto se ve una vez) y revocar.
import { z } from 'zod'
import { crearClave, listarClaves, revocarClave } from '../cuentas/claves.js'
import { actorWeb, leer, type Registrar } from './comun.js'

const Nueva = z.object({ name: z.string(), project_ids: z.array(z.string()), permission: z.enum(['read', 'write']) })
const Id = z.object({ id: z.string() })

export const registrarClaves: Registrar = (app, ctx) => {
  app.get('/api/claves', async (req) => listarClaves(ctx.db, await actorWeb(ctx, req)))

  app.post('/api/claves', async (req, reply) => {
    const actor = await actorWeb(ctx, req)
    return reply.code(201).send(await crearClave(ctx.db, actor, ctx.clock(), leer(Nueva, req.body)))
  })

  app.delete('/api/claves/:id', async (req) => revocarClave(ctx.db, await actorWeb(ctx, req), ctx.clock(), leer(Id, req.params).id))
}
