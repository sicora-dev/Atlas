// F17 · Servidor MCP: clave Bearer, Origin, instrucciones, prompts y herramientas de lectura dentro del alcance.
import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { revocarClave } from '../../src/cuentas/claves.js'
import { crearEnlace } from '../../src/dominio/enlaces.js'
import type { BrainApp } from '../../src/dominio/tipos.js'
import { INSTRUCCIONES } from '../../src/mcp/instrucciones.js'
import { ESCRITURA } from '../../src/mcp/servidor.js'
import { claveDe, cuenta, doc, llamar, montarMcp, nombres, ORIGEN, rpc, T0 } from './mcp-apoyo.js'

let app: BrainApp
beforeEach(async () => {
  app = await montarMcp()
})
afterEach(async () => {
  await app.close()
})

/** El nombre de antes como nombre del producto: «company-brain» o «cerebro» que no sea «cerebro personal» (B6). */
const NOMBRE_VIEJO = /company[-_ ]?brain|cerebro(?! personal)/i
const LECTURA = ['project_list', 'document_search', 'document_get', 'graph_neighbors', 'association_suggest', 'context_get']

describe('servidor MCP: conexión y lectura', () => {
  it('al conectarse da las instrucciones y los prompts, y cada herramienta dice cuándo usarla', async () => {
    const clave = await claveDe(app, 'alba', ['atlas'], 'read')
    const ini = await rpc(app, clave, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'p', version: '1' } })
    expect(ini.status).toBe(200)
    expect(ini.m.result.instructions).toBe(INSTRUCCIONES)
    expect(INSTRUCCIONES.length).toBeLessThan(2000)
    const lista = (await rpc(app, clave, 'tools/list', {})).m.result.tools as Array<{ name: string; description: string }>
    // Con clave de lectura salen estas seis y ninguna de escritura (F19 añade project_resolve, también de lectura).
    expect(lista.map((t) => t.name).filter((n) => LECTURA.includes(n))).toEqual(LECTURA)
    expect(lista.some((t) => ESCRITURA.has(t.name))).toBe(false)
    for (const t of lista) expect(t.description.startsWith('Cuándo usarla:')).toBe(true)
    expect((await rpc(app, clave, 'prompts/list', {})).m.result.prompts.map((p: { name: string }) => p.name)).toEqual(['cerrar_sesion', 'consolidar'])
    const cerrar = (await rpc(app, clave, 'prompts/get', { name: 'cerrar_sesion' })).m.result.messages[0].content.text as string
    expect(cerrar.includes('session_end')).toBe(true)
  })

  it('tools/list describe los efectos de las 17 herramientas con cuatro booleanos explícitos', async () => {
    const clave = await claveDe(app, 'alba', ['atlas'], 'write')
    const lista = (await rpc(app, clave, 'tools/list', {})).m.result.tools as Array<{ name: string; annotations: unknown }>
    const lecturas = ['project_list', 'project_resolve', 'document_search', 'graph_neighbors', 'association_suggest', 'context_get']
    const destructivas = ['document_update', 'link_remove', 'episode_save', 'session_end']
    const idempotentes = [...lecturas, 'document_update', 'link_create', 'link_remove']
    expect(new Set(lista.map((t) => t.name)).size).toBe(17)
    for (const { name, annotations } of lista) {
      expect(annotations, name).toMatchObject({
        readOnlyHint: lecturas.includes(name),
        destructiveHint: destructivas.includes(name),
        idempotentHint: idempotentes.includes(name),
        openWorldHint: false,
      })
    }
  })

  it('B6: el servidor MCP se llama atlas y sus textos nombran el producto como Atlas, nunca «el cerebro» ni «company-brain»', async () => {
    const clave = await claveDe(app, 'alba', ['atlas'], 'write')
    const ini = (await rpc(app, clave, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'p', version: '1' } })).m.result
    const herramientas = (await rpc(app, clave, 'tools/list', {})).m.result.tools as Array<{ description: string }>
    const prompts = (await rpc(app, clave, 'prompts/list', {})).m.result.prompts as Array<{ name: string; description: string }>
    const textos: string[] = [ini.instructions, ...herramientas.map((h) => h.description), ...prompts.map((p) => p.description)]
    for (const p of prompts) textos.push((await rpc(app, clave, 'prompts/get', { name: p.name })).m.result.messages[0].content.text)
    expect([ini.serverInfo.name, herramientas.length, prompts.length]).toEqual(['atlas', 17, 2])
    expect(textos.filter((t) => NOMBRE_VIEJO.test(t))).toEqual([])
    // Nombran Atlas: las instrucciones, la descripción de cerrar_sesion y el texto de los dos prompts.
    expect([ini.instructions.startsWith('Este servidor es Atlas, la memoria compartida de tu equipo:'), textos.filter((t) => t.includes('Atlas')).length]).toEqual([true, 4])
  })

  it('sin clave, con clave inventada o revocada: 401; con un Origin ajeno: 403', async () => {
    const clave = await claveDe(app, 'alba', ['atlas'], 'read')
    expect((await rpc(app, null, 'tools/list', {})).status).toBe(401)
    expect((await rpc(app, `cb_${'A'.repeat(43)}`, 'tools/list', {})).status).toBe(401)
    expect((await rpc(app, clave, 'tools/list', {}, { origin: 'https://otra.web' })).status).toBe(403)
    expect((await rpc(app, clave, 'tools/list', {}, { origin: ORIGEN })).status).toBe(200)
    const [fila] = await app.db.query<{ id: string }>('SELECT id FROM mcp_keys')
    await revocarClave(app.db, cuenta('alba'), T0, fila?.id as string)
    expect((await rpc(app, clave, 'tools/list', {})).status).toBe(401)
  })

  it('proyectos y búsqueda se quedan en el alcance de la clave', async () => {
    const enAtlas = await doc(app, 'alba', 'atlas', 'guia', 'Normas de Atlas')
    await doc(app, 'alba', 'boreal', 'guia', 'Normas de Boreal')
    await doc(app, 'alba', 'palba', 'nota', 'Normas de casa')
    const clave = await claveDe(app, 'alba', ['atlas'], 'read')
    expect(await llamar(app, clave, 'project_list', {})).toEqual({ ok: true, data: { projects: [{ project_id: 'atlas', name: 'Atlas', kind: 'project', my_access: 'owner' }] } })
    const r = await llamar(app, clave, 'document_search', { q: 'normas' })
    expect(r.ok && r.data.results.map((x: { document_id: string }) => x.document_id)).toEqual([enAtlas])
    expect(r.ok && Object.keys(r.data.results[0]).sort()).toEqual(['document_id', 'match', 'project_id', 'project_name', 'snippet', 'title', 'type'])
  })

  it('document_get cuenta como uso; lo oculto da NOT_FOUND igual que lo inexistente', async () => {
    const guia = await doc(app, 'alba', 'atlas', 'guia', 'Despliegue de Atlas')
    const deAlba = await claveDe(app, 'alba', ['atlas'], 'read')
    const g = await llamar(app, deAlba, 'document_get', { document_id: guia })
    expect(g.ok && g.data.title).toBe('Despliegue de Atlas')
    expect(await app.db.query('SELECT 1 FROM document_uses WHERE user_id = $1 AND document_id = $2', ['alba', guia])).toHaveLength(1)
    const deBea = await claveDe(app, 'bea', ['pbea'], 'write')
    expect(await llamar(app, deBea, 'document_get', { document_id: guia })).toEqual({ ok: false, error: 'NOT_FOUND' })
    expect(await llamar(app, deBea, 'document_get', { document_id: randomUUID() })).toEqual({ ok: false, error: 'NOT_FOUND' })
  })

  it('graph_neighbors solo da enlaces con los dos extremos visibles, filtra por tipo y pagina', async () => {
    const a = await doc(app, 'alba', 'atlas', 'guia', 'A')
    const b = await doc(app, 'alba', 'atlas', 'hecho', 'B')
    const c = await doc(app, 'alba', 'atlas', 'nota', 'C')
    const d = await doc(app, 'alba', 'boreal', 'concepto', 'D')
    for (const [to, tipo] of [[b, 'relaciona'], [c, 'depende_de'], [d, 'relaciona']] as const) await crearEnlace(app.db, cuenta('alba'), T0, a, to, tipo)
    const todo = await claveDe(app, 'alba', ['atlas', 'boreal'], 'read')
    const p1 = await llamar(app, todo, 'graph_neighbors', { document_id: a, limit: 2 })
    expect(p1.ok && p1.data.links).toHaveLength(2)
    const p2 = await llamar(app, todo, 'graph_neighbors', { document_id: a, limit: 2, cursor: p1.ok ? p1.data.next_cursor : '' })
    expect(p2.ok && [p2.data.links.length, p2.data.next_cursor]).toEqual([1, null])
    const soloAtlas = await claveDe(app, 'alba', ['atlas'], 'read')
    const v = await llamar(app, soloAtlas, 'graph_neighbors', { document_id: a })
    expect(v.ok && v.data.links.map((l: { other: { document_id: string } }) => l.other.document_id).sort()).toEqual([b, c].sort())
    const r = await llamar(app, todo, 'graph_neighbors', { document_id: a, link_types: ['depende_de'] })
    expect(r.ok && r.data.links.map((l: { to_document_id: string }) => l.to_document_id)).toEqual([c])
    expect(await llamar(app, soloAtlas, 'graph_neighbors', { document_id: d })).toEqual({ ok: false, error: 'NOT_FOUND' })
  })

  it('context_get y association_suggest no salen del alcance', async () => {
    const d = await doc(app, 'alba', 'boreal', 'guia', 'Guía de Boreal')
    const soloAtlas = await claveDe(app, 'alba', ['atlas'], 'read')
    expect(await llamar(app, soloAtlas, 'context_get', { project_id: 'boreal' })).toEqual({ ok: false, error: 'NOT_FOUND' })
    expect(await llamar(app, soloAtlas, 'association_suggest', { document_id: d })).toEqual({ ok: false, error: 'NOT_FOUND' })
    const c = await llamar(app, soloAtlas, 'context_get', { project_id: 'atlas', goal: 'despliegue' })
    expect(c.ok && c.data).toEqual({ project_id: 'atlas', pinned: [], stable: [], episodes: [], neighbors: [], recent_trail: [] })
  })
})
