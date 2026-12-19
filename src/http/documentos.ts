// Rutas web de documentos (PLAN-V1 §4): lista de un proyecto, crear, leer (cuenta como uso), editar con revisión,
// fijar, publicar, herencia, uso y concesiones de documento.
import { z } from 'zod'
import {
  accesosDocumento, actualizarDocumento, cambiarAjuste, crearDocumento, darAccesoDocumento, leerDocumento, listarDocumentosProyecto,
  marcarUso, quitarAccesoDocumento, TIPOS,
} from '../dominio/documentos.js'
import type { DocType } from '../dominio/tipos.js'
import { actorWeb, leer, type Registrar } from './comun.js'

const Id = z.object({ id: z.string() })
const IdUsuario = z.object({ id: z.string(), user_id: z.string() })
const Tipos = z.object({ types: z.string().optional() })
const Nuevo = z.object({ project_id: z.string(), type: z.string(), title: z.string(), body: z.string(), tags: z.array(z.string()).optional() })
const Cambios = z.object({ revision_id: z.string(), title: z.string().optional(), body: z.string().optional(), tags: z.array(z.string()).optional() })
const Fijado = z.object({ pinned: z.boolean() })
const Publico = z.object({ is_public: z.boolean() })
const Herencia = z.object({ inherits_project: z.boolean() })
const Acceso = z.object({ email: z.string(), permission: z.enum(['read', 'write']) })

function tiposDe(texto: string | undefined): DocType[] | undefined {
  if (!texto) return undefined
  return texto.split(',').filter((t): t is DocType => (TIPOS as string[]).includes(t))
}

export const registrarDocumentos: Registrar = (app, ctx) => {
  app.get('/api/proyectos/:id/documentos', async (req) => {
    const actor = await actorWeb(ctx, req)
    return listarDocumentosProyecto(ctx.db, actor, ctx.clock(), leer(Id, req.params).id, tiposDe(leer(Tipos, req.query).types))
  })

  app.post('/api/documentos', async (req, reply) => {
    const actor = await actorWeb(ctx, req)
    const d = leer(Nuevo, req.body)
    return reply.code(201).send(await crearDocumento(ctx.db, actor, ctx.clock(), { ...d, type: d.type as DocType }))
  })

  app.get('/api/documentos/:id', async (req) => leerDocumento(ctx.db, await actorWeb(ctx, req), ctx.clock(), leer(Id, req.params).id, true))

  app.patch('/api/documentos/:id', async (req) => {
    const actor = await actorWeb(ctx, req)
    const { revision_id, ...cambios } = leer(Cambios, req.body)
    return actualizarDocumento(ctx.db, actor, ctx.clock(), leer(Id, req.params).id, revision_id, cambios)
  })

  app.put('/api/documentos/:id/fijado', async (req) =>
    cambiarAjuste(ctx.db, await actorWeb(ctx, req), ctx.clock(), leer(Id, req.params).id, 'pinned', leer(Fijado, req.body).pinned),
  )
  app.put('/api/documentos/:id/publico', async (req) =>
    cambiarAjuste(ctx.db, await actorWeb(ctx, req), ctx.clock(), leer(Id, req.params).id, 'is_public', leer(Publico, req.body).is_public),
  )
  app.put('/api/documentos/:id/herencia', async (req) =>
    cambiarAjuste(ctx.db, await actorWeb(ctx, req), ctx.clock(), leer(Id, req.params).id, 'inherits_project', leer(Herencia, req.body).inherits_project),
  )

  app.post('/api/documentos/:id/uso', async (req, reply) => {
    await marcarUso(ctx.db, await actorWeb(ctx, req), ctx.clock(), leer(Id, req.params).id)
    return reply.code(204).send()
  })

  app.get('/api/documentos/:id/accesos', async (req) => accesosDocumento(ctx.db, await actorWeb(ctx, req), ctx.clock(), leer(Id, req.params).id))

  app.put('/api/documentos/:id/accesos', async (req) => {
    const actor = await actorWeb(ctx, req)
    const { email, permission } = leer(Acceso, req.body)
    return darAccesoDocumento(ctx.db, actor, ctx.clock(), leer(Id, req.params).id, email, permission)
  })

  app.delete('/api/documentos/:id/accesos/:user_id', async (req) => {
    const actor = await actorWeb(ctx, req)
    const { id, user_id } = leer(IdUsuario, req.params)
    return quitarAccesoDocumento(ctx.db, actor, ctx.clock(), id, user_id)
  })
}
