// Herramientas MCP de sesión (D15.3, D16): project_resolve (lectura), session_start, episode_save, trail_add y
// session_end (escritura). La lógica vive en src/dominio/sesiones.ts.
import { z } from 'zod'
import { anotarRastro, cerrarSesion, guardarEpisodio, iniciarSesion, resolverProyecto } from '../dominio/sesiones.js'
import { herramienta, type RegistrarHerramientas } from './servidor.js'

export const registrarSesiones: RegistrarHerramientas = (s, p) => {
  const { ctx, actor } = p

  herramienta(s, p, 'project_resolve', z.object({ repo_url: z.string() }), async (a) => resolverProyecto(ctx.db, actor, a.repo_url))

  herramienta(s, p, 'session_start', z.object({ client: z.string(), repo_url: z.string().optional() }), async (a) => iniciarSesion(ctx.db, actor, ctx.clock(), a))

  herramienta(
    s,
    p,
    'episode_save',
    z.object({ session_id: z.string(), topic: z.string(), title: z.string(), body: z.string(), tags: z.array(z.string()).optional() }),
    async (a) => guardarEpisodio(ctx.db, actor, ctx.clock(), a),
  )

  herramienta(s, p, 'trail_add', z.object({ session_id: z.string(), text: z.string() }), async (a) => anotarRastro(ctx.db, actor, ctx.clock(), a))

  herramienta(s, p, 'session_end', z.object({ session_id: z.string(), summary: z.string() }), async (a) => cerrarSesion(ctx.db, actor, ctx.clock(), a))
}
