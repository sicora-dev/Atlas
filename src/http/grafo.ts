// Ruta web del grafo (PLAN-V1 §4): GET /api/grafo?project_ids=&types=&link_types=&cross_only=1 → GraphScene.
import { z } from 'zod'
import { TIPOS } from '../dominio/documentos.js'
import { TIPOS_MANUALES } from '../dominio/enlaces.js'
import { escenaGrafo } from '../dominio/grafo.js'
import type { DocType, LinkType } from '../dominio/tipos.js'
import { actorWeb, leer, type Registrar } from './comun.js'

const Consulta = z.object({
  project_ids: z.string().optional(),
  types: z.string().optional(),
  link_types: z.string().optional(),
  cross_only: z.enum(['0', '1']).optional(),
})
const TIPOS_ENLACE: LinkType[] = [...TIPOS_MANUALES, 'se_basa_en']
const lista = (t: string | undefined) => (t ? t.split(',').filter((x) => x.length > 0) : undefined)

export const registrarGrafo: Registrar = (app, ctx) => {
  app.get('/api/grafo', async (req) => {
    const actor = await actorWeb(ctx, req)
    const c = leer(Consulta, req.query)
    return escenaGrafo(ctx.db, actor, {
      project_ids: lista(c.project_ids),
      types: lista(c.types)?.filter((t): t is DocType => (TIPOS as string[]).includes(t)),
      link_types: lista(c.link_types)?.filter((t): t is LinkType => (TIPOS_ENLACE as string[]).includes(t)),
      cross_only: c.cross_only === '1',
    })
  })
}
