// F19 · Sesiones de agente: repositorio → proyecto, dónde se guarda, episodios por tema, rastro privado y cierre.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Actor } from '../../src/acceso/acceso.js'
import { anotarRastro, cerrarSesion, cerrarSesionesInactivas, guardarEpisodio, iniciarSesion, limpiar, listarSesiones } from '../../src/dominio/sesiones.js'
import type { BrainApp, Database } from '../../src/dominio/tipos.js'
import { claveDe, cuenta, llamar, montarMcp, T0 } from './mcp-apoyo.js'

let app: BrainApp
beforeEach(async () => {
  app = await montarMcp()
  await app.db.query("INSERT INTO projects (id, name, kind, owner_id, created_at) VALUES ('cbea', 'Cosas de Bea', 'project', 'bea', $1)", [T0])
  await app.db.query("INSERT INTO project_repositories VALUES ('atlas', 'github.com/alba/atlas', $1), ('cbea', 'github.com/alba/atlas', $1)", [T0])
  await app.db.query("INSERT INTO project_grants VALUES ('atlas', 'bea', 'write', $1)", [T0])
})
afterEach(async () => {
  await app.close()
})

const ok = <T>(r: { ok: true; data: T } | { ok: false; error: string }): T => {
  if (!r.ok) throw new Error(r.error)
  return r.data
}

describe('sesiones de agente', () => {
  it('limpiar quita lo privado y las claves', () => {
    const clave = `cb_${'x'.repeat(42)}-`
    expect(limpiar(`Hola <private>secreto</private> con ${clave} y sk-ant-abcdefghij y Bearer abc.def fin`)).toBe('Hola con [oculto] y [oculto] y Bearer abc.def fin')
  })

  it('project_resolve elige titular antes que escritura, ignora lo que no ve y cae al personal o a ninguno', async () => {
    const bea = await claveDe(app, 'bea', ['atlas', 'cbea', 'pbea'], 'read')
    expect(ok(await llamar(app, bea, 'project_resolve', { repo_url: 'git@github.com:Alba/Atlas.git' }))).toEqual({ project_id: 'cbea', name: 'Cosas de Bea', via: 'repositorio' })
    const soloAtlas = await claveDe(app, 'bea', ['atlas'], 'read')
    expect(ok(await llamar(app, soloAtlas, 'project_resolve', { repo_url: 'https://github.com/alba/atlas' }))).toEqual({ project_id: 'atlas', name: 'Atlas', via: 'repositorio' })
    const carlos = await claveDe(app, 'alba', ['boreal', 'palba'], 'read')
    expect(ok(await llamar(app, carlos, 'project_resolve', { repo_url: 'https://github.com/alba/atlas' }))).toEqual({ project_id: 'palba', name: 'Personal', via: 'personal' })
    const sinPersonal = await claveDe(app, 'alba', ['boreal'], 'read')
    expect(ok(await llamar(app, sinPersonal, 'project_resolve', { repo_url: 'github.com/otra/cosa' }))).toEqual({ project_id: null, name: null, via: 'ninguno' })
  })

  it('session_start guarda en el proyecto si se escribe en él; si no, en el personal; sin personal, episode_save da FORBIDDEN', async () => {
    await app.db.query("UPDATE project_grants SET permission = 'read' WHERE user_id = 'bea'")
    const bea = await claveDe(app, 'bea', ['atlas', 'pbea'], 'write')
    expect(ok(await llamar(app, bea, 'session_start', { client: 'hermes', repo_url: 'https://github.com/alba/atlas.git' }))).toMatchObject({ project_id: 'atlas', save_project_id: 'pbea' })
    const sinPersonal = await claveDe(app, 'bea', ['atlas'], 'write')
    const s = ok(await llamar(app, sinPersonal, 'session_start', { client: 'claude_code', repo_url: 'github.com/alba/atlas' }))
    expect(s).toMatchObject({ project_id: 'atlas', save_project_id: null })
    expect(await llamar(app, sinPersonal, 'episode_save', { session_id: s.session_id, topic: 't', title: 'x', body: 'y' })).toEqual({ ok: false, error: 'FORBIDDEN' })
    const alba = await claveDe(app, 'alba', ['atlas'], 'write')
    expect(ok(await llamar(app, alba, 'session_start', { client: 'hermes' }))).toMatchObject({ project_id: null, save_project_id: null })
  })

  it('episode_save actualiza el mismo tema y crea otro tema; la sesión de otra cuenta no existe', async () => {
    const alba = await claveDe(app, 'alba', ['atlas', 'palba'], 'write')
    const { session_id } = ok(await llamar(app, alba, 'session_start', { client: 'claude_code', repo_url: 'github.com/alba/atlas' }))
    const e1 = ok(await llamar(app, alba, 'episode_save', { session_id, topic: 'despliegue', title: 'Decisión', body: 'No en viernes.' }))
    const e2 = ok(await llamar(app, alba, 'episode_save', { session_id, topic: 'despliegue', title: 'Decisión', body: 'Ni en víspera <private>de mi boda</private>.' }))
    const e3 = ok(await llamar(app, alba, 'episode_save', { session_id, topic: 'caché', title: 'Error resuelto', body: 'Vaciar la caché.' }))
    expect([e1.created, e2.created, e3.created, e2.document_id === e1.document_id, e3.document_id === e1.document_id]).toEqual([true, false, true, true, false])
    const [d] = await app.db.query<{ body: string; type: string; project_id: string }>('SELECT body, type, project_id FROM documents WHERE id = $1', [e1.document_id])
    expect(d).toEqual({ body: 'Ni en víspera .', type: 'episodio', project_id: 'atlas' })
    const bea = await claveDe(app, 'bea', ['atlas', 'pbea'], 'write')
    expect(await llamar(app, bea, 'episode_save', { session_id, topic: 'x', title: 'x', body: 'y' })).toEqual({ ok: false, error: 'NOT_FOUND' })
    expect(await llamar(app, bea, 'trail_add', { session_id, text: 'hola' })).toEqual({ ok: false, error: 'NOT_FOUND' })
  })

  it('el rastro es privado y limpio; session_end cierra la sesión y deja el resumen en el rastro, no en un episodio', async () => {
    const alba = await claveDe(app, 'alba', ['atlas', 'palba'], 'write')
    const { session_id } = ok(await llamar(app, alba, 'session_start', { client: 'claude_code', repo_url: 'github.com/alba/atlas' }))
    ok(await llamar(app, alba, 'trail_add', { session_id, text: 'Revisa el despliegue <private>pin 1234</private>' }))
    ok(await llamar(app, alba, 'trail_add', { session_id, text: '<private>solo esto</private>' }))
    expect(ok(await llamar(app, alba, 'context_get', { project_id: 'atlas' })).recent_trail).toEqual(['Revisa el despliegue'])
    const bea = await claveDe(app, 'bea', ['atlas', 'pbea'], 'write')
    expect(ok(await llamar(app, bea, 'context_get', { project_id: 'atlas' })).recent_trail).toEqual([])
    const c1 = ok(await llamar(app, alba, 'session_end', { session_id, summary: 'Objetivo: x. Hecho: y.' }))
    const c2 = ok(await llamar(app, alba, 'session_end', { session_id, summary: 'Objetivo: x. Hecho: y. Pendiente: z.' }))
    expect([c1, c2]).toEqual([{ document_id: null }, { document_id: null }])
    const [s] = await app.db.query<{ ended_at: Date }>('SELECT ended_at FROM agent_sessions WHERE id = $1', [session_id])
    expect(s?.ended_at.toISOString()).toBe(T0.toISOString())
    const lista = await listarSesiones(app.db, cuenta('alba'))
    expect(lista.map((x) => [x.client, x.project_name, x.prompts.map((p) => p.text), x.episodes.map((e) => e.title)])).toEqual([
      ['claude_code', 'Atlas', ['Revisa el despliegue', 'Objetivo: x. Hecho: y.', 'Objetivo: x. Hecho: y. Pendiente: z.'], []],
    ])
    expect(await listarSesiones(app.db, cuenta('bea'))).toEqual([])
  })

  it('G1: el resumen de cierre de Bea, aunque escriba en Atlas, va a su rastro privado y a ningún documento que vea Alba', async () => {
    const bea = await claveDe(app, 'bea', ['atlas', 'pbea'], 'write')
    const s = ok(await llamar(app, bea, 'session_start', { client: 'claude_code', repo_url: 'github.com/alba/atlas' }))
    expect(s.save_project_id).toBe('atlas')
    const resumen = 'Sesión cerrada.\n\nÚltima respuesta del agente:\nEstoy de baja y busco otro trabajo'
    expect(ok(await llamar(app, bea, 'session_end', { session_id: s.session_id, summary: resumen }))).toEqual({ document_id: null })
    expect(await app.db.query('SELECT id FROM documents WHERE body LIKE $1 OR title LIKE $1', ['%busco otro trabajo%'])).toEqual([])
    const alba = await claveDe(app, 'alba', ['atlas', 'boreal', 'palba'], 'read')
    expect(ok(await llamar(app, alba, 'document_search', { q: 'baja trabajo' })).results).toEqual([])
    expect((await listarSesiones(app.db, cuenta('bea'))).map((x) => x.prompts.map((p) => p.text))).toEqual([[resumen]])
  })

  it('I1: ocho episode_save a la vez con el mismo tema dan un solo episodio; uno lo crea y los demás lo actualizan', async () => {
    const alba = await claveDe(app, 'alba', ['atlas', 'palba'], 'write')
    const { session_id } = ok(await llamar(app, alba, 'session_start', { client: 'claude_code', repo_url: 'github.com/alba/atlas' }))
    const r = await Promise.all(Array.from({ length: 8 }, (_, i) => llamar(app, alba, 'episode_save', { session_id, topic: 'despliegue', title: 'Decisión', body: `Versión ${i}.` })))
    expect(r.map((x) => (x.ok ? (x.data.created ? 'creado' : 'actualizado') : x.error)).sort()).toEqual([...Array(7).fill('actualizado'), 'creado'])
    expect(await app.db.query("SELECT count(*)::int AS n FROM documents WHERE type = 'episodio'")).toEqual([{ n: 1 }])
  })

  it('I1: episode_save toma el bloqueo de (sesión, tema) como primera sentencia de su transacción', async () => {
    const alba = await claveDe(app, 'alba', ['atlas', 'palba'], 'write')
    const { session_id } = ok(await llamar(app, alba, 'session_start', { client: 'claude_code', repo_url: 'github.com/alba/atlas' }))
    const dentro: string[] = []
    const db: Database = {
      ...app.db,
      transaction: (fn) =>
        app.db.transaction((tx) =>
          fn({
            query: (sql, params) => {
              dentro.push(sql)
              return tx.query(sql, params)
            },
          }),
        ),
    }
    const e = await guardarEpisodio(db, cuenta('alba'), T0, { session_id, topic: 'caché', title: 'Error resuelto', body: 'Vaciar la caché.' })
    expect(e.created).toBe(true)
    expect(dentro[0]).toBe('SELECT pg_advisory_xact_lock(7316002, hashtext($1))')
    expect(dentro.some((q) => q.startsWith('INSERT INTO session_episodes'))).toBe(true)
  })

  it('project_lost: una sesión sin proyecto (repositorio sin vincular y sin el personal en el alcance) no es un proyecto perdido', async () => {
    const bea = await claveDe(app, 'bea', ['atlas'], 'write')
    expect(ok(await llamar(app, bea, 'session_start', { client: 'hermes', repo_url: 'github.com/nadie/nada' })).project_id).toBe(null)
    expect((await listarSesiones(app.db, cuenta('bea'))).map((s) => [s.project_id, s.project_name, s.project_lost])).toEqual([[null, null, false]])
  })

  it('I4: la lista de sesiones no dice el nombre de un proyecto que la cuenta ya no ve', async () => {
    const bea = await claveDe(app, 'bea', ['atlas', 'pbea'], 'write')
    ok(await llamar(app, bea, 'session_start', { client: 'hermes', repo_url: 'github.com/alba/atlas' }))
    expect((await listarSesiones(app.db, cuenta('bea'))).map((s) => [s.project_id, s.project_name, s.project_lost])).toEqual([['atlas', 'Atlas', false]])
    await app.db.query("DELETE FROM project_grants WHERE project_id = 'atlas' AND user_id = 'bea'")
    await app.db.query("UPDATE projects SET name = 'Atlas - plan de despidos' WHERE id = 'atlas'")
    expect((await listarSesiones(app.db, cuenta('bea'))).map((s) => [s.project_id, s.project_name, s.project_lost])).toEqual([[null, null, true]])
    expect((await listarSesiones(app.db, cuenta('alba'))).map((s) => s.project_name)).toEqual([])
  })
  it('B4: sin actividad en 4 horas el servidor la cierra sin resumen ni documentos; si el cliente vuelve, se reabre la misma', async () => {
    await claveDe(app, 'alba', ['atlas', 'palba'], 'write')
    const [k] = await app.db.query<{ id: string }>("SELECT id FROM mcp_keys WHERE user_id = 'alba'")
    const alba: Actor = { user_id: 'alba', role: 'member', scope: ['atlas', 'palba'], key_permission: 'write', key_id: k?.id ?? null }
    const h = (n: number) => new Date(T0.getTime() + n * 3_600_000)
    const web = cuenta('alba')
    const estado = async () => (await listarSesiones(app.db, web)).map((s) => [s.session_id, s.ended_at, s.end_reason])
    const documentos = async () => (await app.db.query('SELECT 1 FROM documents')).length
    const { session_id } = await iniciarSesion(app.db, alba, T0, { client: 'hermes', repo_url: 'github.com/alba/atlas' })
    await anotarRastro(app.db, alba, h(1), { session_id, text: 'arregla el test de login' })
    const antes = await documentos()
    expect(await cerrarSesionesInactivas(app.db, new Date(h(5).getTime() - 60_000))).toBe(0)
    expect(await cerrarSesionesInactivas(app.db, h(5))).toBe(1)
    expect(await cerrarSesionesInactivas(app.db, h(6))).toBe(0)
    expect(await estado()).toEqual([[session_id, h(1).toISOString(), 'inactividad']])
    expect((await listarSesiones(app.db, web))[0]?.prompts.map((p) => p.text)).toEqual(['arregla el test de login'])
    expect(await documentos()).toBe(antes)
    // El cliente vuelve con el mismo session_id: se reabre, sin error y sin otra sesión.
    await anotarRastro(app.db, alba, h(8), { session_id, text: 'y ahora el de registro' })
    expect(await estado()).toEqual([[session_id, null, null]])
    expect(await cerrarSesionesInactivas(app.db, h(12))).toBe(1)
    expect((await guardarEpisodio(app.db, alba, h(13), { session_id, topic: 'login', title: 'Error resuelto', body: 'Era la zona horaria.' })).created).toBe(true)
    expect(await estado()).toEqual([[session_id, null, null]])
    expect(await cerrarSesionesInactivas(app.db, h(18))).toBe(1)
    expect(await estado()).toEqual([[session_id, h(13).toISOString(), 'inactividad']])
    // session_end después de un cierre por inactividad: la cierra su cliente, a esa hora.
    await cerrarSesion(app.db, alba, h(19), { session_id, summary: 'Sesión de Hermes cerrada.' })
    expect(await estado()).toEqual([[session_id, h(19).toISOString(), 'cliente']])
    expect(await cerrarSesionesInactivas(app.db, h(30))).toBe(0)
    // Una sesión que cerró su cliente no se reabre con actividad posterior.
    await anotarRastro(app.db, alba, h(31), { session_id, text: 'tarde' })
    expect(await estado()).toEqual([[session_id, h(19).toISOString(), 'cliente']])
  })
})
