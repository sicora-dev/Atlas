// Enlaces con tipo entre documentos, también entre proyectos (PETICION 6 y 9; D6d). Crear o quitar exige escribir
// en el origen y leer el destino; no cambia la revisión ni la fecha de ningún extremo (PLAN.md §2.3).
import { clavePermiteEscribir, permisoDocumento, type Actor } from '../acceso/acceso.js'
import { leerDocumento } from './documentos.js'
import { ErrorApi } from './errores.js'
import type { Database, Document, ManualLinkType } from './tipos.js'

export const TIPOS_MANUALES: ManualLinkType[] = ['relaciona', 'depende_de', 'parte_de', 'contradice', 'sustituye']

async function comprobar(db: Database, actor: Actor, from: string, to: string, type: string): Promise<void> {
  if (!clavePermiteEscribir(actor)) throw new ErrorApi('FORBIDDEN')
  if (!(TIPOS_MANUALES as string[]).includes(type) || from === to) throw new ErrorApi('INVALID')
  const origen = await permisoDocumento(db, actor, from)
  const destino = await permisoDocumento(db, actor, to)
  if (origen === 'none' || destino === 'none') throw new ErrorApi('NOT_FOUND')
  if (origen === 'read') throw new ErrorApi('FORBIDDEN')
}

/** Crea el enlace (idempotente). Devuelve si se creó y el documento de origen ya con sus enlaces visibles. */
export async function crearEnlace(db: Database, actor: Actor, ahora: Date, from: string, to: string, type: string): Promise<{ created: boolean; documento: Document }> {
  await comprobar(db, actor, from, to, type)
  const filas = await db.query(
    `INSERT INTO document_links (from_document_id, to_document_id, type, created_by, created_at) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT DO NOTHING RETURNING from_document_id`,
    [from, to, type, actor.user_id, ahora],
  )
  return { created: filas.length === 1, documento: await leerDocumento(db, actor, ahora, from, false) }
}

/** Quita el enlace. Si no existe o no se ve, NOT_FOUND sin más detalle. */
export async function quitarEnlace(db: Database, actor: Actor, ahora: Date, from: string, to: string, type: string): Promise<Document> {
  await comprobar(db, actor, from, to, type)
  const filas = await db.query(
    'DELETE FROM document_links WHERE from_document_id = $1 AND to_document_id = $2 AND type = $3 RETURNING from_document_id',
    [from, to, type],
  )
  if (filas.length === 0) throw new ErrorApi('NOT_FOUND')
  return leerDocumento(db, actor, ahora, from, false)
}
