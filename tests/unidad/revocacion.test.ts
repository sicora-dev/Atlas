// F15g · Una revocación que cae entre dos sentencias de la misma petición no deja ver lo revocado: toda lectura de
// documentos une la vista de visibles en la misma sentencia (D6; revisión F1-F14, m1).
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Actor } from '../../src/acceso/acceso.js'
import { crearPglite, desdePglite } from '../../src/bd/conexion.js'
import { aplicarMigraciones } from '../../src/bd/migraciones.js'
import { cambiarAjuste, crearDocumento } from '../../src/dominio/documentos.js'
import { bandeja, proponer } from '../../src/dominio/propuestas.js'
import { sugerencias } from '../../src/dominio/sugerencias.js'
import type { Database, Embedder } from '../../src/dominio/tipos.js'

const T0 = new Date('2026-12-01T09:00:00.000Z')
const web = (user_id: string): Actor => ({ user_id, role: 'member', scope: null, key_permission: null, key_id: null })
const [alba, bea] = [web('alba'), web('bea')]
let db: Database

const sinSignificado: Embedder = {
  model: 'nulo',
  dimensions: 1024,
  similarityThreshold: 0.99,
  async embed(): Promise<number[][]> {
    throw new Error('sin servicio')
  },
}

/** La misma base, pero justo después de la primera consulta se lanza `revocar`: la revocación cae entre dos
 *  sentencias de la misma petición, que es el hueco que deja una lectura hecha fuera de la vista. */
function revocandoTrasLaPrimera(revocar: () => Promise<unknown>): Database {
  let hecho = false
  return {
    query: async <Row,>(sql: string, params?: unknown[]) => {
      const filas = await db.query<Row>(sql, params)
      if (!hecho) {
        hecho = true
        await revocar()
      }
      return filas
    },
    exec: (sql) => db.exec(sql),
    transaction: (fn) => db.transaction(fn),
    close: () => db.close(),
  }
}

beforeEach(async () => {
  db = desdePglite(await crearPglite())
  await aplicarMigraciones(db, T0)
  for (const u of ['alba', 'bea']) {
    await db.query("INSERT INTO users (id, email, display_name, password_hash, role, created_at) VALUES ($1, $1 || '@e.es', initcap($1), 'x', 'member', $2)", [u, T0])
  }
  await db.query("INSERT INTO projects (id, name, kind, owner_id, created_at) VALUES ('atlas', 'Atlas', 'project', 'alba', $1), ('boreal', 'Boreal', 'project', 'alba', $1)", [T0])
  await db.query("INSERT INTO project_grants VALUES ('atlas', 'bea', 'write', $1), ('boreal', 'bea', 'read', $1)", [T0])
})
afterEach(async () => {
  await db.close()
})

describe('revocación a mitad de una petición', () => {
  it('bandeja: si Bea deja de leer una fuente a mitad de la petición, la propuesta no le sale ni ve el título de esa fuente', async () => {
    const e1 = (await crearDocumento(db, bea, T0, { project_id: 'atlas', type: 'episodio', title: 'Martes: falló el despliegue', body: 'Texto.' })).document_id
    const e2 = (await crearDocumento(db, alba, T0, { project_id: 'atlas', type: 'episodio', title: 'Episodio que Alba deja de compartir', body: 'Texto.' })).document_id
    await proponer(db, bea, T0, { project_id: 'atlas', source_document_ids: [e1, e2], type: 'hecho', title: 'La caché rompe los despliegues', body: 'Vaciarla antes.' })
    expect((await bandeja(db, bea)).map((p) => p.sources.map((s) => s.title))).toEqual([['Martes: falló el despliegue', 'Episodio que Alba deja de compartir']])
    const r = await bandeja(revocandoTrasLaPrimera(() => cambiarAjuste(db, alba, T0, e2, 'inherits_project', false)), bea)
    expect(JSON.stringify(r)).not.toContain('Episodio que Alba deja de compartir')
    expect(r).toEqual([])
  })

  it('sugerencias: si Bea deja de leer el origen a mitad de la petición, no recibe nada calculado con él', async () => {
    const x = (await crearDocumento(db, alba, T0, { project_id: 'atlas', type: 'guia', title: 'Pasos del despliegue', body: 'Subir la versión.', tags: ['despliegue'] })).document_id
    await crearDocumento(db, alba, T0, { project_id: 'boreal', type: 'guia', title: 'Lista de comprobación', body: 'Antes de publicar.', tags: ['despliegue'] })
    expect((await sugerencias(db, bea, x, sinSignificado)).map((s) => s.document.title)).toEqual(['Lista de comprobación'])
    const r = await sugerencias(revocandoTrasLaPrimera(() => db.query("DELETE FROM project_grants WHERE project_id = 'atlas' AND user_id = 'bea'")), bea, x, sinSignificado)
    expect(r).toEqual([])
  })
})
