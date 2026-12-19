// F14 · Contexto: fijado, estable del objetivo, últimos episodios, vecinos de un salto con su motivo y rastro propio.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Actor } from '../../src/acceso/acceso.js'
import { crearPglite, desdePglite } from '../../src/bd/conexion.js'
import { aplicarMigraciones } from '../../src/bd/migraciones.js'
import { contexto } from '../../src/dominio/contexto.js'
import { cambiarAjuste, crearDocumento } from '../../src/dominio/documentos.js'
import { crearEnlace } from '../../src/dominio/enlaces.js'
import type { ContextItem, Database, DocType } from '../../src/dominio/tipos.js'

const T0 = new Date('2026-12-01T09:00:00.000Z')
const web = (user_id: string): Actor => ({ user_id, role: 'member', scope: null, key_permission: null, key_id: null })
const [alba, bea] = [web('alba'), web('bea')]
let db: Database
let minuto = 0

const doc = async (project_id: string, title: string, type: DocType, body = 'Texto.') =>
  (await crearDocumento(db, alba, new Date(T0.getTime() + 60000 * minuto++), { project_id, type, title, body })).document_id
const titulos = (xs: ContextItem[]) => xs.map((x) => x.title)

beforeEach(async () => {
  minuto = 0
  db = desdePglite(await crearPglite())
  await aplicarMigraciones(db, T0)
  for (const u of ['alba', 'bea']) {
    await db.query("INSERT INTO users (id, email, display_name, password_hash, role, created_at) VALUES ($1, $1 || '@e.es', $1, 'x', 'member', $2)", [u, T0])
  }
  await db.query("INSERT INTO projects (id, name, kind, owner_id, created_at) VALUES ('atlas', 'Atlas', 'project', 'alba', $1), ('boreal', 'Boreal', 'project', 'alba', $1)", [T0])
  await db.query("INSERT INTO project_grants VALUES ('atlas', 'bea', 'read', $1)", [T0])
})
afterEach(async () => {
  await db.close()
})

describe('contexto', () => {
  it('trae lo fijado, lo estable del objetivo y los 5 últimos episodios; las semillas son solo las 3 primeras', async () => {
    const p = await doc('atlas', 'Normas de Atlas', 'nota')
    await cambiarAjuste(db, alba, T0, p, 'pinned', true)
    const g = await doc('atlas', 'Despliegue de Atlas', 'guia', 'Pasos para el despliegue.')
    await doc('atlas', 'Atlas usa dos servidores', 'hecho')
    const eps: string[] = []
    for (let i = 1; i <= 6; i++) eps.push(await doc('atlas', `Episodio ${i}`, 'episodio'))
    const lejano = await doc('boreal', 'Vecino de fuera de las semillas', 'nota')
    await crearEnlace(db, alba, T0, eps[3] ?? '', lejano, 'relaciona')
    await crearEnlace(db, alba, T0, p, g, 'relaciona')
    const c = await contexto(db, alba, T0, 'atlas', 'despliegue')
    expect([titulos(c.pinned), titulos(c.stable), titulos(c.episodes)]).toEqual([
      ['Normas de Atlas'],
      ['Despliegue de Atlas'],
      ['Episodio 6', 'Episodio 5', 'Episodio 4', 'Episodio 3', 'Episodio 2'],
    ])
    expect(c.neighbors).toEqual([])
    expect(c.stable[0]?.snippet).toBe('Pasos para el despliegue.')
    const sinObjetivo = await contexto(db, alba, T0, 'atlas')
    expect(titulos(sinObjetivo.stable)).toEqual(['Atlas usa dos servidores', 'Despliegue de Atlas'])
  })

  it('los vecinos son de un salto, visibles y con su motivo; la semilla primera pesa más', async () => {
    const g = await doc('atlas', 'Despliegue de Atlas', 'guia', 'Pasos para el despliegue.')
    const h = await doc('atlas', 'Atlas usa dos servidores', 'hecho')
    const v = await doc('boreal', 'Plan de vuelta atrás', 'concepto')
    const w = await doc('boreal', 'Teléfonos de guardia', 'nota')
    await crearEnlace(db, alba, T0, g, h, 'relaciona')
    await crearEnlace(db, alba, T0, g, v, 'depende_de')
    await crearEnlace(db, alba, T0, v, w, 'relaciona')
    const deAlba = await contexto(db, alba, T0, 'atlas', 'despliegue')
    expect(deAlba.neighbors.map((x) => [x.title, x.reason])).toEqual([
      ['Plan de vuelta atrás', 'enlazado con "Despliegue de Atlas" (depende_de)'],
      ['Atlas usa dos servidores', 'enlazado con "Despliegue de Atlas" (relaciona)'],
    ])
    const deBea = await contexto(db, bea, T0, 'atlas', 'despliegue')
    expect(titulos(deBea.neighbors)).toEqual(['Atlas usa dos servidores'])
    expect(JSON.stringify(deBea)).not.toContain('vuelta atrás')

    const e = await doc('atlas', 'Episodio del despliegue', 'episodio')
    const n2 = await doc('boreal', 'Vecino del episodio', 'nota')
    await crearEnlace(db, alba, T0, e, n2, 'depende_de')
    expect(titulos((await contexto(db, alba, T0, 'atlas', 'despliegue')).neighbors)).toEqual(['Plan de vuelta atrás', 'Atlas usa dos servidores', 'Vecino del episodio'])
  })

  it('los enlaces a lo que Bea no ve no le quitan sitio: recibe el vecino visible aunque haya tres ocultos delante', async () => {
    const p = await doc('atlas', 'Normas de Atlas', 'nota')
    await cambiarAjuste(db, alba, T0, p, 'pinned', true)
    for (let i = 1; i <= 3; i++) await crearEnlace(db, alba, T0, p, await doc('boreal', `Oculto ${i}`, 'nota'), 'depende_de')
    await crearEnlace(db, alba, T0, p, await doc('atlas', 'Nota visible', 'nota'), 'relaciona')
    // Empate entre los tres ocultos: el orden es por document_id, así que se compara ordenado por título.
    expect(titulos((await contexto(db, alba, T0, 'atlas')).neighbors).sort()).toEqual(['Oculto 1', 'Oculto 2', 'Oculto 3'])
    expect(titulos((await contexto(db, bea, T0, 'atlas')).neighbors)).toEqual(['Nota visible'])
  })

  it('el rastro reciente es solo de la propia cuenta y de ese proyecto: las 5 últimas, en orden', async () => {
    await db.query("INSERT INTO mcp_keys (id, user_id, name, key_hash, permission, project_ids, created_at) VALUES ('k1', 'alba', 'k', 'h1', 'write', '{atlas}', $1), ('k2', 'bea', 'k', 'h2', 'read', '{atlas}', $1)", [T0])
    await db.query("INSERT INTO agent_sessions (id, user_id, key_id, client, project_id, started_at) VALUES ('s1', 'alba', 'k1', 'claude-code', 'atlas', $1), ('s2', 'bea', 'k2', 'hermes', 'atlas', $1), ('s3', 'alba', 'k1', 'hermes', 'boreal', $1)", [T0])
    for (let i = 1; i <= 7; i++) await db.query("INSERT INTO session_trail (session_id, user_id, text, created_at) VALUES ('s1', 'alba', $1, $2)", [`Petición ${i}`, new Date(T0.getTime() + i * 1000)])
    await db.query("INSERT INTO session_trail (session_id, user_id, text, created_at) VALUES ('s2', 'bea', 'De Bea', $1), ('s3', 'alba', 'De Boreal', $1)", [new Date(T0.getTime() + 9000)])
    expect((await contexto(db, alba, T0, 'atlas')).recent_trail).toEqual(['Petición 3', 'Petición 4', 'Petición 5', 'Petición 6', 'Petición 7'])
    expect((await contexto(db, bea, T0, 'atlas')).recent_trail).toEqual(['De Bea'])
  })

  it('un proyecto que no se ve, o fuera del alcance de la clave, da NOT_FOUND', async () => {
    await expect(contexto(db, bea, T0, 'boreal')).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(contexto(db, { ...alba, scope: ['atlas'], key_permission: 'read', key_id: 'k' }, T0, 'boreal')).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })
})
