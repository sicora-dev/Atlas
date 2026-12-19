// Herramientas MCP de escritura (PLAN-V1 §5.2): crear y corregir documentos, enlazar, marcar uso y proponer una
// síntesis. Con clave de solo lectura no salen en tools/list y dan FORBIDDEN antes de mirar nada (servidor.ts).
import { z } from 'zod'
import { actualizarDocumento, crearDocumento, marcarUso, TIPOS } from '../dominio/documentos.js'
import { crearEnlace, quitarEnlace, TIPOS_MANUALES } from '../dominio/enlaces.js'
import { limpiarDocumento, limpiarEtiquetas } from '../dominio/limpieza.js'
import { proponer, TIPOS_SINTESIS } from '../dominio/propuestas.js'
import type { DocType, ManualLinkType, McpTools, SynthesisType } from '../dominio/tipos.js'
import { herramienta, type RegistrarHerramientas } from './servidor.js'

const TIPO = z.enum(TIPOS as [DocType, ...DocType[]])
const TIPO_MANUAL = z.enum(TIPOS_MANUALES as [ManualLinkType, ...ManualLinkType[]])
const TIPO_SINTESIS = z.enum(TIPOS_SINTESIS as [SynthesisType, ...SynthesisType[]])
const ENLACE = z.object({ from_document_id: z.string(), to_document_id: z.string(), type: TIPO_MANUAL })

export const registrarEscritura: RegistrarHerramientas = (s, p) => {
  const { ctx, actor } = p

  herramienta(
    s,
    p,
    'document_create',
    z.object({ project_id: z.string(), type: TIPO, title: z.string(), body: z.string(), tags: z.array(z.string()).optional() }),
    async (a): Promise<McpTools['document_create']['out']> => {
      // Lo que escribe un agente pasa por la limpieza: sin <private> ni claves (revisión B2, I3).
      const d = await crearDocumento(ctx.db, actor, ctx.clock(), { ...a, title: limpiarDocumento(a.title), body: limpiarDocumento(a.body), tags: limpiarEtiquetas(a.tags) })
      return { document_id: d.document_id, revision_id: d.revision_id }
    },
  )

  herramienta(
    s,
    p,
    'document_update',
    z.object({ document_id: z.string(), revision_id: z.string(), title: z.string().optional(), body: z.string().optional(), tags: z.array(z.string()).optional() }),
    async (a): Promise<McpTools['document_update']['out']> => {
      const d = await actualizarDocumento(ctx.db, actor, ctx.clock(), a.document_id, a.revision_id, {
        title: a.title === undefined ? undefined : limpiarDocumento(a.title),
        body: a.body === undefined ? undefined : limpiarDocumento(a.body),
        tags: limpiarEtiquetas(a.tags),
      })
      return { document_id: d.document_id, revision_id: d.revision_id }
    },
  )

  herramienta(s, p, 'link_create', ENLACE, async (a): Promise<McpTools['link_create']['out']> => ({
    created: (await crearEnlace(ctx.db, actor, ctx.clock(), a.from_document_id, a.to_document_id, a.type)).created,
  }))

  herramienta(s, p, 'link_remove', ENLACE, async (a): Promise<McpTools['link_remove']['out']> => {
    await quitarEnlace(ctx.db, actor, ctx.clock(), a.from_document_id, a.to_document_id, a.type)
    return { removed: true }
  })

  herramienta(s, p, 'memory_mark_used', z.object({ document_id: z.string() }), async (a): Promise<McpTools['memory_mark_used']['out']> => {
    await marcarUso(ctx.db, actor, ctx.clock(), a.document_id)
    return { recorded: true }
  })

  herramienta(
    s,
    p,
    'consolidation_propose',
    z.object({ project_id: z.string(), source_document_ids: z.array(z.string()), type: TIPO_SINTESIS, title: z.string(), body: z.string(), tags: z.array(z.string()).optional() }),
    async (a): Promise<McpTools['consolidation_propose']['out']> =>
      proponer(ctx.db, actor, ctx.clock(), { ...a, title: limpiarDocumento(a.title), body: limpiarDocumento(a.body), tags: limpiarEtiquetas(a.tags) }),
  )
}
