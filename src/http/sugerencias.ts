// Ruta web de sugerencias (PLAN-V1 §4 y §9): GET /api/documentos/:id/sugerencias → Suggestion[] (hasta 5).
import { z } from 'zod'
import { sugerencias } from '../dominio/sugerencias.js'
import { actorWeb, leer, type Registrar } from './comun.js'

const Id = z.object({ id: z.string() })

export const registrarSugerencias: Registrar = (app, ctx) => {
  app.get('/api/documentos/:id/sugerencias', async (req) => {
    const actor = await actorWeb(ctx, req)
    return sugerencias(ctx.db, actor, leer(Id, req.params).id, ctx.embedder)
  })
}
