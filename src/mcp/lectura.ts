// Herramientas MCP de lectura (PLAN-V1 §5.2): proyectos, búsqueda, documento, vecinos, sugerencias y contexto.
// Todas pasan por el módulo de acceso con el alcance de la clave: lo que no se ve responde como si no existiera.
import { z } from 'zod'
import { permisoDocumento } from '../acceso/acceso.js'
import { buscar } from '../dominio/busqueda.js'
import { contexto } from '../dominio/contexto.js'
import { enlacesVisibles, leerDocumento, TIPOS } from '../dominio/documentos.js'
import { ErrorApi } from '../dominio/errores.js'
import { listarProyectos } from '../dominio/proyectos.js'
import { listaSignificado } from '../dominio/significado.js'
import { sugerencias } from '../dominio/sugerencias.js'
import type { DocType, LinkType, McpTools } from '../dominio/tipos.js'
import { herramienta, type RegistrarHerramientas } from './servidor.js'

const TIPO = z.enum(TIPOS as [DocType, ...DocType[]])
const TIPO_ENLACE = z.enum(['relaciona', 'depende_de', 'parte_de', 'contradice', 'sustituye', 'se_basa_en'] as [LinkType, ...LinkType[]])

/** Cursor opaco igual que el de la búsqueda: base64url de {o: desplazamiento}. */
function desde(cursor: string | undefined): number {
  if (!cursor) return 0
  try {
    const o = (JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as { o?: unknown }).o
    if (typeof o === 'number' && Number.isInteger(o) && o >= 0) return o
  } catch {
    // cursor roto: INVALID abajo
  }
  throw new ErrorApi('INVALID')
}

export const registrarLectura: RegistrarHerramientas = (s, p) => {
  const { ctx, actor } = p

  herramienta(s, p, 'project_list', z.object({}), async (): Promise<McpTools['project_list']['out']> => ({
    projects: (await listarProyectos(ctx.db, actor)).map((x) => ({ project_id: x.project_id, name: x.name, kind: x.kind, my_access: x.my_access })),
  }))

  herramienta(
    s,
    p,
    'document_search',
    z.object({ q: z.string().optional(), project_ids: z.array(z.string()).optional(), types: z.array(TIPO).optional(), limit: z.number().optional(), cursor: z.string().optional() }),
    async (a): Promise<McpTools['document_search']['out']> => {
      const r = await buscar(ctx.db, actor, ctx.clock(), a, listaSignificado(ctx.db, ctx.embedder))
      return { results: r.results.map((x) => ({ ...x.document, snippet: x.snippet, match: x.match })), next_cursor: r.next_cursor }
    },
  )

  herramienta(s, p, 'document_get', z.object({ document_id: z.string() }), async (a): Promise<McpTools['document_get']['out']> => {
    // Leer con document_get cuenta como uso (D8).
    const d = await leerDocumento(ctx.db, actor, ctx.clock(), a.document_id, true)
    return {
      document_id: d.document_id, project_id: d.project_id, project_name: d.project_name, type: d.type, title: d.title, body: d.body, tags: d.tags,
      author_name: d.author_name, created_at: d.created_at, updated_at: d.updated_at, revision_id: d.revision_id, pinned: d.pinned,
      is_public: d.is_public, sources: d.sources,
    }
  })

  herramienta(
    s,
    p,
    'graph_neighbors',
    z.object({ document_id: z.string(), link_types: z.array(TIPO_ENLACE).optional(), limit: z.number().optional(), cursor: z.string().optional() }),
    async (a): Promise<McpTools['graph_neighbors']['out']> => {
      if ((await permisoDocumento(ctx.db, actor, a.document_id)) === 'none') throw new ErrorApi('NOT_FOUND')
      const tipos = a.link_types?.length ? a.link_types : null
      const todos = (await enlacesVisibles(ctx.db, actor, a.document_id)).filter((l) => tipos === null || tipos.includes(l.type))
      const limite = Math.min(Math.max(Math.trunc(a.limit ?? 20), 1), 50)
      const o = desde(a.cursor)
      const siguiente = o + limite < todos.length ? Buffer.from(JSON.stringify({ o: o + limite })).toString('base64url') : null
      return { links: todos.slice(o, o + limite), next_cursor: siguiente }
    },
  )

  herramienta(s, p, 'association_suggest', z.object({ document_id: z.string() }), async (a): Promise<McpTools['association_suggest']['out']> => ({
    suggestions: await sugerencias(ctx.db, actor, a.document_id, ctx.embedder),
  }))

  herramienta(s, p, 'context_get', z.object({ project_id: z.string(), goal: z.string().optional() }), async (a): Promise<McpTools['context_get']['out']> =>
    contexto(ctx.db, actor, ctx.clock(), a.project_id, a.goal, listaSignificado(ctx.db, ctx.embedder)),
  )
}
