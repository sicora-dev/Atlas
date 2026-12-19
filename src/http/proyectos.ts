// Rutas web de proyectos, concesiones de proyecto y repositorios (PLAN-V1 §4).
import { z } from 'zod'
import {
  accesosProyecto, crearProyecto, darAccesoProyecto, listarProyectos, obtenerProyecto, quitarAccesoProyecto, quitarRepositorio,
  vincularRepositorio,
} from '../dominio/proyectos.js'
import { actorWeb, leer, type Registrar } from './comun.js'

const Id = z.object({ id: z.string() })
const IdUsuario = z.object({ id: z.string(), user_id: z.string() })
const Nombre = z.object({ name: z.string() })
const Acceso = z.object({ email: z.string(), permission: z.enum(['read', 'write']) })
const Url = z.object({ url: z.string() })

export const registrarProyectos: Registrar = (app, ctx) => {
  app.get('/api/proyectos', async (req) => listarProyectos(ctx.db, await actorWeb(ctx, req)))

  app.post('/api/proyectos', async (req, reply) => {
    const actor = await actorWeb(ctx, req)
    return reply.code(201).send(await crearProyecto(ctx.db, actor, ctx.clock(), leer(Nombre, req.body).name))
  })

  app.get('/api/proyectos/:id', async (req) => obtenerProyecto(ctx.db, await actorWeb(ctx, req), leer(Id, req.params).id))

  app.get('/api/proyectos/:id/accesos', async (req) => accesosProyecto(ctx.db, await actorWeb(ctx, req), leer(Id, req.params).id))

  app.put('/api/proyectos/:id/accesos', async (req) => {
    const actor = await actorWeb(ctx, req)
    const { email, permission } = leer(Acceso, req.body)
    return darAccesoProyecto(ctx.db, actor, ctx.clock(), leer(Id, req.params).id, email, permission)
  })

  app.delete('/api/proyectos/:id/accesos/:user_id', async (req) => {
    const actor = await actorWeb(ctx, req)
    const { id, user_id } = leer(IdUsuario, req.params)
    return quitarAccesoProyecto(ctx.db, actor, id, user_id)
  })

  app.post('/api/proyectos/:id/repositorios', async (req) => {
    const actor = await actorWeb(ctx, req)
    return vincularRepositorio(ctx.db, actor, ctx.clock(), leer(Id, req.params).id, leer(Url, req.body).url)
  })

  app.delete('/api/proyectos/:id/repositorios', async (req) => {
    const actor = await actorWeb(ctx, req)
    return quitarRepositorio(ctx.db, actor, leer(Id, req.params).id, leer(Url, req.body).url)
  })
}
