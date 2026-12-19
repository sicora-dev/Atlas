// Ruta web de búsqueda (PLAN-V1 §4 y §7). Sin selector de modo: siempre híbrida (palabras, significado y activación).
import { z } from 'zod'
import { buscar } from '../dominio/busqueda.js'
import { TIPOS } from '../dominio/documentos.js'
import { listaSignificado } from '../dominio/significado.js'
import type { DocType } from '../dominio/tipos.js'
import { actorWeb, leer, type Registrar } from './comun.js'

const Consulta = z.object({
  q: z.string().max(500).optional(),
  project_ids: z.string().optional(),
  types: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
  cursor: z.string().max(200).optional(),
})

const lista = (t: string | undefined) => (t ? t.split(',').filter((x) => x.length > 0) : undefined)

export const registrarBusqueda: Registrar = (app, ctx) => {
  app.get('/api/buscar', async (req) => {
    const actor = await actorWeb(ctx, req)
    const c = leer(Consulta, req.query)
    const types = lista(c.types)?.filter((t): t is DocType => (TIPOS as string[]).includes(t))
    const filtros = { q: c.q, project_ids: lista(c.project_ids), types, limit: c.limit, cursor: c.cursor }
    return buscar(ctx.db, actor, ctx.clock(), filtros, listaSignificado(ctx.db, ctx.embedder))
  })
}
