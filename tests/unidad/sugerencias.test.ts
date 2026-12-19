// F13 · Sugerencias: solo legibles de otros proyectos sin enlace, señales en orden, motivo en llano y nada de lo oculto.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Actor } from '../../src/acceso/acceso.js'
import { crearPglite, desdePglite } from '../../src/bd/conexion.js'
import { aplicarMigraciones } from '../../src/bd/migraciones.js'
import { crearDocumento } from '../../src/dominio/documentos.js'
import { crearEnlace } from '../../src/dominio/enlaces.js'
import { indexarPendientes } from '../../src/dominio/significado.js'
import { sugerencias } from '../../src/dominio/sugerencias.js'
import type { Database, Embedder } from '../../src/dominio/tipos.js'

const T0 = new Date('2026-12-01T09:00:00.000Z')
const web = (user_id: string): Actor => ({ user_id, role: 'member', scope: null, key_permission: null, key_id: null })
const [alba, bea] = [web('alba'), web('bea')]
let db: Database

/** Embedder falso: «revertir», «deshacer», «restaurar» y «recuperar» son el mismo concepto. */
const embedder: Embedder = {
  model: 'falso',
  dimensions: 1024,
  similarityThreshold: 0.5,
  async embed(textos: string[]): Promise<number[][]> {
    return textos.map((t) => {
      const v = new Array<number>(1024).fill(0)
      for (const p of t.toLowerCase().split(/[^a-záéíóúñ]+/)) if (['revertir', 'deshacer', 'restaurar', 'recuperar'].includes(p)) v[0] = (v[0] ?? 0) + 1
      v[1023] = 0.01
      return v
    })
  },
}
const doc = async (project_id: string, title: string, body: string, tags: string[] = []) =>
  (await crearDocumento(db, alba, T0, { project_id, type: 'guia', title, body, tags })).document_id
const de = async (actor: Actor, id: string) => (await sugerencias(db, actor, id, embedder)).map((s) => [s.document.title, s.reason])

beforeEach(async () => {
  db = desdePglite(await crearPglite())
  await aplicarMigraciones(db, T0)
  for (const u of ['alba', 'bea']) {
    await db.query("INSERT INTO users (id, email, display_name, password_hash, role, created_at) VALUES ($1, $1 || '@e.es', $1, 'x', 'member', $2)", [u, T0])
  }
  await db.query(
    "INSERT INTO projects (id, name, kind, owner_id, created_at) VALUES ('atlas', 'Atlas', 'project', 'alba', $1), ('boreal', 'Boreal', 'project', 'alba', $1), ('cosmos', 'Cosmos', 'project', 'alba', $1)",
    [T0],
  )
  await db.query("INSERT INTO project_grants VALUES ('atlas', 'bea', 'read', $1), ('boreal', 'bea', 'read', $1)", [T0])
})
afterEach(async () => {
  await db.close()
})

describe('sugerencias', () => {
  it('solo sugiere legibles de otros proyectos sin enlace, con el motivo de la etiqueta', async () => {
    const x = await doc('atlas', 'Pasos del despliegue', 'Subir la versión.', ['despliegue'])
    await doc('atlas', 'Otra guía de Atlas', 'Bajar la versión.', ['despliegue'])
    const y = await doc('boreal', 'Lista de comprobación', 'Antes de publicar.', ['despliegue'])
    await doc('boreal', 'Menú de la cena', 'Croquetas y tarta.')
    expect(await de(alba, x)).toEqual([['Lista de comprobación', 'Comparten la etiqueta "despliegue"']])
    await crearEnlace(db, alba, T0, y, x, 'relaciona')
    expect(await de(alba, x)).toEqual([])
  })

  it('un vecino visible en común va antes que una etiqueta en común', async () => {
    const x = await doc('atlas', 'Pasos del despliegue', 'Subir la versión.', ['despliegue'])
    const n = await doc('atlas', 'Servidor de pruebas', 'Máquina de ensayo.')
    const c = await doc('boreal', 'Copias de seguridad', 'Cada noche.')
    await doc('boreal', 'Lista de comprobación', 'Antes de publicar.', ['despliegue'])
    await crearEnlace(db, alba, T0, x, n, 'depende_de')
    await crearEnlace(db, alba, T0, c, n, 'relaciona')
    expect(await de(alba, x)).toEqual([
      ['Copias de seguridad', 'Los dos están enlazados con "Servidor de pruebas"'],
      ['Lista de comprobación', 'Comparten la etiqueta "despliegue"'],
    ])
  })

  it('cuentan también las palabras en común (Jaccard ≥ 0,20) y el parecido por significado', async () => {
    const x = await doc('atlas', 'Revertir una entrega fallida', 'Volver a la versión anterior del servidor.')
    await doc('boreal', 'Versión anterior del servidor', 'Volver a la versión anterior.')
    await doc('cosmos', 'Restaurar la copia de ayer', 'Paso a paso.')
    await doc('cosmos', 'Menú de la cena', 'Croquetas y tarta.')
    expect(await de(alba, x)).toEqual([['Versión anterior del servidor', 'Usan muchas palabras en común']])
    await indexarPendientes(db, embedder)
    expect(await de(alba, x)).toEqual([
      ['Versión anterior del servidor', 'Usan muchas palabras en común'],
      ['Restaurar la copia de ayer', 'Dicen algo parecido con otras palabras'],
    ])
  })

  it('lo que Bea no lee no se le sugiere aunque comparta etiqueta con el origen; a Alba, sí', async () => {
    const x = await doc('atlas', 'Pasos del despliegue', 'Subir la versión.', ['despliegue'])
    await doc('cosmos', 'Lista secreta de Cosmos', 'Antes de publicar.', ['despliegue'])
    expect(await de(alba, x)).toEqual([['Lista secreta de Cosmos', 'Comparten la etiqueta "despliegue"']])
    expect(await de(bea, x)).toEqual([])
  })

  it('a Bea no le sale nada de lo que no lee, ni cuenta un vecino que no ve; desde lo que no ve, NOT_FOUND', async () => {
    const x = await doc('atlas', 'Pasos del despliegue', 'Subir la versión.')
    const n = await doc('cosmos', 'Servidor secreto', 'Solo Alba.')
    const c = await doc('boreal', 'Copias de seguridad', 'Cada noche.')
    const s = await doc('cosmos', 'Lista de Cosmos', 'Antes de publicar.')
    await crearEnlace(db, alba, T0, x, n, 'depende_de')
    await crearEnlace(db, alba, T0, c, n, 'relaciona')
    await crearEnlace(db, alba, T0, s, n, 'relaciona')
    // Empate en todas las señales: el orden final es por document_id, así que aquí se compara ordenado por título.
    expect((await de(alba, x)).sort((a, b) => String(a[0]).localeCompare(String(b[0])))).toEqual([
      ['Copias de seguridad', 'Los dos están enlazados con "Servidor secreto"'],
      ['Lista de Cosmos', 'Los dos están enlazados con "Servidor secreto"'],
    ])
    expect(await de(bea, x)).toEqual([])
    await expect(sugerencias(db, bea, n, embedder)).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })
})
