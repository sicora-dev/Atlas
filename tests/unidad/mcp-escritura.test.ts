// F18 · Herramientas MCP de escritura: clave de lectura sin ellas, FORBIDDEN antes de mirar, y cada una por el
// mismo camino que la web (permisos, revisión, enlaces, usos y propuestas).
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { BrainApp } from '../../src/dominio/tipos.js'
import { claveDe, doc, llamar, montarMcp, nombres, T0 } from './mcp-apoyo.js'

let app: BrainApp
beforeEach(async () => {
  app = await montarMcp()
  await app.db.query("INSERT INTO project_grants VALUES ('atlas', 'bea', 'read', $1)", [T0])
})
afterEach(async () => {
  await app.close()
})

const ESCRITURA = ['document_create', 'document_update', 'link_create', 'link_remove', 'memory_mark_used', 'consolidation_propose']

describe('servidor MCP: escritura', () => {
  it('con clave de escritura salen las de escritura; con la de lectura no salen y dan FORBIDDEN antes de mirar nada', async () => {
    const escribe = await claveDe(app, 'alba', ['atlas'], 'write')
    const lee = await claveDe(app, 'alba', ['atlas'], 'read')
    expect((await nombres(app, escribe)).filter((n) => ESCRITURA.includes(n))).toEqual(ESCRITURA)
    expect((await nombres(app, lee)).filter((n) => ESCRITURA.includes(n))).toEqual([])
    expect(await llamar(app, lee, 'document_update', { document_id: 'no-existe', revision_id: 'r', body: 'x' })).toEqual({ ok: false, error: 'FORBIDDEN' })
    expect(await llamar(app, lee, 'memory_mark_used', { document_id: 'no-existe' })).toEqual({ ok: false, error: 'FORBIDDEN' })
    expect(await app.db.query('SELECT 1 FROM documents')).toHaveLength(0)
  })

  it('crear y corregir con la revisión vigente; una revisión vieja da CONFLICT; sin escritura en el proyecto, FORBIDDEN', async () => {
    const alba = await claveDe(app, 'alba', ['atlas'], 'write')
    const c = await llamar(app, alba, 'document_create', { project_id: 'atlas', type: 'guia', title: 'Cómo desplegar', body: 'Pasos.' })
    if (!c.ok) throw new Error(c.error)
    const u = await llamar(app, alba, 'document_update', { document_id: c.data.document_id, revision_id: c.data.revision_id, body: 'Pasos nuevos.' })
    expect(u.ok && u.data.revision_id !== c.data.revision_id).toBe(true)
    expect(await llamar(app, alba, 'document_update', { document_id: c.data.document_id, revision_id: c.data.revision_id, body: 'Viejo.' })).toEqual({ ok: false, error: 'CONFLICT' })
    const bea = await claveDe(app, 'bea', ['atlas', 'pbea'], 'write')
    expect(await llamar(app, bea, 'document_create', { project_id: 'atlas', type: 'nota', title: 'x', body: 'y' })).toEqual({ ok: false, error: 'FORBIDDEN' })
    expect(await llamar(app, bea, 'document_create', { project_id: 'boreal', type: 'nota', title: 'x', body: 'y' })).toEqual({ ok: false, error: 'NOT_FOUND' })
  })

  it('enlazar, quitar el enlace y marcar uso', async () => {
    const a = await doc(app, 'alba', 'atlas', 'guia', 'A')
    const b = await doc(app, 'alba', 'boreal', 'concepto', 'B')
    const alba = await claveDe(app, 'alba', ['atlas', 'boreal'], 'write')
    expect(await llamar(app, alba, 'link_create', { from_document_id: a, to_document_id: b, type: 'depende_de' })).toEqual({ ok: true, data: { created: true } })
    expect(await llamar(app, alba, 'link_create', { from_document_id: a, to_document_id: b, type: 'depende_de' })).toEqual({ ok: true, data: { created: false } })
    expect(await llamar(app, alba, 'link_remove', { from_document_id: a, to_document_id: b, type: 'depende_de' })).toEqual({ ok: true, data: { removed: true } })
    expect(await llamar(app, alba, 'link_remove', { from_document_id: a, to_document_id: b, type: 'depende_de' })).toEqual({ ok: false, error: 'NOT_FOUND' })
    expect(await llamar(app, alba, 'memory_mark_used', { document_id: a })).toEqual({ ok: true, data: { recorded: true } })
    expect(await app.db.query('SELECT 1 FROM document_uses WHERE user_id = $1 AND document_id = $2', ['alba', a])).toHaveLength(1)
  })

  it('consolidation_propose deja la propuesta en la bandeja y rechaza fuentes que no son episodios', async () => {
    const e1 = await doc(app, 'alba', 'atlas', 'episodio', 'Martes')
    const guia = await doc(app, 'alba', 'atlas', 'guia', 'Guía')
    const alba = await claveDe(app, 'alba', ['atlas'], 'write')
    const mala = await llamar(app, alba, 'consolidation_propose', { project_id: 'atlas', source_document_ids: [e1, guia], type: 'hecho', title: 'x', body: 'y' })
    expect(mala).toEqual({ ok: false, error: 'INVALID' })
    const p = await llamar(app, alba, 'consolidation_propose', { project_id: 'atlas', source_document_ids: [e1], type: 'hecho', title: 'Hecho', body: 'Texto.' })
    expect(p.ok && typeof p.data.proposal_id).toBe('string')
    expect(await app.db.query("SELECT 1 FROM proposals WHERE status = 'pendiente'")).toHaveLength(1)
  })

  it('I3: lo marcado <private> y las claves no se guardan en document_create, document_update, consolidation_propose ni episode_save', async () => {
    const alba = await claveDe(app, 'alba', ['atlas'], 'write')
    const CB = `cb_${'Z'.repeat(43)}`
    const c = await llamar(app, alba, 'document_create', { project_id: 'atlas', type: 'nota', title: 'Nota <private>secreta</private>', body: `publico <private>PRIV-DOC</private> y clave ${CB}\n    sangría`, tags: ['<private>priv-tag</private>', 'ops'] })
    if (!c.ok) throw new Error(c.error)
    const [d] = await app.db.query<{ title: string; body: string; tags: string[] }>('SELECT title, body, tags FROM documents WHERE id = $1', [c.data.document_id])
    expect(d).toEqual({ title: 'Nota', body: 'publico  y clave [oculto]\n    sangría', tags: ['ops'] })
    const u = await llamar(app, alba, 'document_update', { document_id: c.data.document_id, revision_id: c.data.revision_id, body: 'otra <private>PRIV-SIN-CIERRE' })
    expect(u.ok).toBe(true)
    expect((await app.db.query<{ body: string }>('SELECT body FROM documents WHERE id = $1', [c.data.document_id]))[0]?.body).toBe('otra')
    const e1 = await doc(app, 'alba', 'atlas', 'episodio', 'Martes')
    const p = await llamar(app, alba, 'consolidation_propose', { project_id: 'atlas', source_document_ids: [e1], type: 'hecho', title: 'Hecho', body: `Texto <private>PRIV-PROP</private> password=Sup3rSecreta ${CB}` })
    expect(p.ok).toBe(true)
    expect(JSON.stringify(await app.db.query('SELECT * FROM proposals'))).not.toMatch(/PRIV-PROP|Sup3r|cb_Z/)
    const s = await llamar(app, alba, 'session_start', { client: 'hermes' })
    if (!s.ok) throw new Error(s.error)
    await app.db.query("UPDATE agent_sessions SET save_project_id = 'atlas' WHERE id = $1", [s.data.session_id])
    expect((await llamar(app, alba, 'episode_save', { session_id: s.data.session_id, topic: 't', title: 'T', body: 'B', tags: ['<private>x</private>', 'ok'] })).ok).toBe(true)
    expect(await app.db.query("SELECT tags FROM documents WHERE type = 'episodio' AND title = 'T'")).toEqual([{ tags: ['ok'] }])
  })
})
