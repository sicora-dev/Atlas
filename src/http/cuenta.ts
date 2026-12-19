// Rutas web de cuenta y administración (PLAN-V1 §4): entrar, salir, invitación, alta, cambio de contraseña,
// invitaciones y cuentas. La administración no da acceso a contenido (D3).
import { z } from 'zod'
import {
  aceptarInvitacion, cambiarContrasena, cancelarInvitacion, consultarInvitacion, enlaceCambioContrasena, enlaceDe, entrar, inhabilitar,
  invitar, listarCuentas, listarInvitaciones, salir, usuario,
} from '../cuentas/cuentas.js'
import { ErrorApi } from '../dominio/errores.js'
import { actorWeb, COOKIE_SESION, exigirAdmin, leer, ponerCookie, quitarCookie, type Registrar } from './comun.js'

const Entrar = z.object({ email: z.string(), password: z.string() })
const Token = z.object({ token: z.string() })
const Alta = z.object({ token: z.string(), display_name: z.string(), password: z.string() })
const Cambio = z.object({ token: z.string(), password: z.string() })
const Correo = z.object({ email: z.string() })
const Inhabilitada = z.object({ disabled: z.boolean() })
const Id = z.object({ id: z.string() })

export const registrarCuenta: Registrar = (app, ctx) => {
  app.get('/api/salud', async () => ({ ok: true }))

  app.get('/api/sesion', async (req) => {
    const actor = await actorWeb(ctx, req)
    const u = await usuario(ctx.db, actor.user_id)
    if (!u) throw new ErrorApi('UNAUTHENTICATED')
    return u
  })

  app.post('/api/sesion', async (req, reply) => {
    const { email, password } = leer(Entrar, req.body)
    const r = await entrar(ctx.db, ctx.clock(), email, password)
    if (!r) throw new ErrorApi('UNAUTHENTICATED')
    ponerCookie(reply, r.token)
    return r.user
  })

  app.delete('/api/sesion', async (req, reply) => {
    await salir(ctx.db, req.cookies[COOKIE_SESION])
    quitarCookie(reply)
    return reply.code(204).send()
  })

  app.post('/api/invitacion/consultar', async (req) => consultarInvitacion(ctx.db, ctx.clock(), leer(Token, req.body).token))

  app.post('/api/registro', async (req, reply) => {
    const { token, display_name, password } = leer(Alta, req.body)
    const u = await aceptarInvitacion(ctx.db, ctx.clock(), token, display_name, password)
    const r = await entrar(ctx.db, ctx.clock(), u.email, password)
    if (r) ponerCookie(reply, r.token)
    return reply.code(201).send(u)
  })

  app.post('/api/contrasena', async (req, reply) => {
    const { token, password } = leer(Cambio, req.body)
    await cambiarContrasena(ctx.db, ctx.clock(), token, password)
    return reply.code(204).send()
  })

  app.get('/api/admin/invitaciones', async (req) => {
    exigirAdmin(await actorWeb(ctx, req))
    return listarInvitaciones(ctx.db, ctx.clock())
  })

  app.post('/api/admin/invitaciones', async (req, reply) => {
    const actor = await actorWeb(ctx, req)
    exigirAdmin(actor)
    const { invitation, secreto } = await invitar(ctx.db, ctx.clock(), actor.user_id, leer(Correo, req.body).email)
    return reply.code(201).send({ invitation, link: enlaceDe(ctx.publicOrigin, 'invitacion', secreto) })
  })

  app.delete('/api/admin/invitaciones/:id', async (req) => {
    exigirAdmin(await actorWeb(ctx, req))
    return cancelarInvitacion(ctx.db, ctx.clock(), leer(Id, req.params).id)
  })

  app.get('/api/admin/cuentas', async (req) => {
    exigirAdmin(await actorWeb(ctx, req))
    return listarCuentas(ctx.db)
  })

  app.put('/api/admin/cuentas/:id/inhabilitada', async (req) => {
    exigirAdmin(await actorWeb(ctx, req))
    return inhabilitar(ctx.db, ctx.clock(), leer(Id, req.params).id, leer(Inhabilitada, req.body).disabled)
  })

  app.post('/api/admin/cuentas/:id/enlace-contrasena', async (req, reply) => {
    const actor = await actorWeb(ctx, req)
    exigirAdmin(actor)
    const { secreto } = await enlaceCambioContrasena(ctx.db, ctx.clock(), leer(Id, req.params).id, actor.user_id)
    return reply.code(201).send({ link: enlaceDe(ctx.publicOrigin, 'cambio_contrasena', secreto) })
  })
}
