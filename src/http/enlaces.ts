// Rutas web de enlaces (PLAN-V1 §4). Confirmar una sugerencia es crear un `relaciona` igual que uno manual.
import { z } from 'zod'
import { crearEnlace, quitarEnlace } from '../dominio/enlaces.js'
import { actorWeb, leer, type Registrar } from './comun.js'

const Enlace = z.object({ from_document_id: z.string(), to_document_id: z.string(), type: z.string() })

export const registrarEnlaces: Registrar = (app, ctx) => {
  app.post('/api/enlaces', async (req) => {
    const actor = await actorWeb(ctx, req)
    const e = leer(Enlace, req.body)
    return (await crearEnlace(ctx.db, actor, ctx.clock(), e.from_document_id, e.to_document_id, e.type)).documento
  })

  app.delete('/api/enlaces', async (req) => {
    const actor = await actorWeb(ctx, req)
    const e = leer(Enlace, req.body)
    return quitarEnlace(ctx.db, actor, ctx.clock(), e.from_document_id, e.to_document_id, e.type)
  })
}
