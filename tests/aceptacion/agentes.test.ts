// E13, E18 y E19 · Agentes por MCP (PETICION 2; D4, D6g, D13, D15, D16).
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { describe, expect, it } from 'vitest'
import { Agente } from './apoyo/clientes.js'
import { agenteDe, buscar, crearClave, crearDoc, crearMundo, darProyecto, esperar, personal } from './apoyo/mundo.js'

const ejecutar = promisify(execFile)
const GANCHO = fileURLToPath(new URL('../../kit/claude-code/cerebro-gancho.mjs', import.meta.url))
const PUERTO = 3412

async function gancho(cwd: string, url: string, clave: string): Promise<{ code: number; stdout: string }> {
  const hijo = ejecutar(process.execPath, [GANCHO, 'session-start'], {
    cwd,
    env: { ...process.env, CEREBRO_URL: url, CEREBRO_CLAVE: clave },
    timeout: 20_000,
  })
  hijo.child.stdin?.end(JSON.stringify({ hook_event_name: 'SessionStart', source: 'startup', cwd, session_id: 'prueba' }))
  try {
    const r = await hijo
    return { code: 0, stdout: r.stdout }
  } catch (e) {
    const err = e as { code?: number; stdout?: string }
    return { code: typeof err.code === 'number' ? err.code : 1, stdout: err.stdout ?? '' }
  }
}

describe('Agentes', () => {
  it('E13 Una clave de solo lectura de Atlas: se ve una vez, se guarda como huella, no escribe ni sale de Atlas y se revoca al momento', async () => {
    const m = await crearMundo()
    try {
      const guia = await crearDoc(m.alba, m.atlas, 'guia', 'Normas de Atlas', 'Las normas del proyecto.')
      await crearDoc(m.alba, await personal(m.alba), 'nota', 'Normas de casa', 'Las normas de mi casa.')
      const nueva = await crearClave(m.alba, 'Hermes', [m.atlas], 'read')
      expect(nueva.secret).toMatch(/^cb_[A-Za-z0-9_-]{43}$/)
      const lista = esperar(await m.alba.get('/api/claves'), 200)
      expect(JSON.stringify(lista)).not.toContain(nueva.secret)
      const filas = await m.app.db.query('SELECT * FROM mcp_keys')
      expect(JSON.stringify(filas)).not.toContain(nueva.secret)
      expect(JSON.stringify(filas)).toContain(createHash('sha256').update(nueva.secret).digest('hex'))

      const agente = new Agente(m.app, nueva.secret)
      const ini = await agente.inicializar()
      expect(ini.status).toBe(200)
      const nombres = (await agente.herramientas()).map((h) => h.name)
      expect(nombres).toContain('document_search')
      expect(nombres).not.toContain('document_create')
      expect(nombres).not.toContain('episode_save')

      const s = await agente.llamar('document_search', { q: 'normas' })
      expect(s.ok && s.data.results.map((r) => r.document_id)).toEqual([guia.document_id])
      const p = await agente.llamar('project_list', {})
      expect(p.ok && p.data.projects.map((x) => x.project_id)).toEqual([m.atlas])
      const c = await agente.llamar('document_create', { project_id: m.atlas, type: 'nota', title: 'x', body: 'y' })
      expect(c).toEqual({ ok: false, error: 'FORBIDDEN', status: 200 })
      // Una clave de solo lectura se rechaza antes de mirar si el documento existe.
      const u = await agente.llamar('document_update', { document_id: 'no-existe', revision_id: 'r', body: 'x' })
      expect(u).toEqual({ ok: false, error: 'FORBIDDEN', status: 200 })

      expect((await new Agente(m.app, null).rpc('tools/list', {})).status).toBe(401)
      expect((await new Agente(m.app, 'cb_inventada').rpc('tools/list', {})).status).toBe(401)

      expect((await m.bea.del(`/api/claves/${nueva.key.key_id}`)).status).toBe(404)
      esperar(await m.alba.del(`/api/claves/${nueva.key.key_id}`), 200)
      const tras = await agente.llamar('document_search', { q: 'normas' })
      expect(tras.ok === false && tras.status).toBe(401)
    } finally {
      await m.app.close()
    }
  })

  it('E18 Alba abre Claude Code en el repositorio de Atlas y, sin pedirlo, su agente ya tiene el contexto de Atlas', async () => {
    const m = await crearMundo()
    try {
      const pr = esperar(await m.alba.post(`/api/proyectos/${m.atlas}/repositorios`, { url: 'git@github.com:alba/atlas.git' }), 200)
      expect(pr.repositories).toEqual(['github.com/alba/atlas'])
      await crearDoc(m.alba, m.atlas, 'guia', 'Normas del repositorio Atlas', 'Las pruebas se lanzan con scripts/check.sh.')
      const claveAlba = await crearClave(m.alba, 'Claude Code', [m.atlas, await personal(m.alba)], 'write')
      const agente = new Agente(m.app, claveAlba.secret)

      // Al conectarse recibe las instrucciones; cada herramienta dice cuándo usarla; hay prompts.
      const ini = await agente.inicializar()
      const instrucciones: string = ini.result?.instructions ?? ''
      expect(instrucciones.length).toBeGreaterThan(200)
      expect(instrucciones.length).toBeLessThan(2000)
      expect(instrucciones).toContain('document_search')
      expect(instrucciones).toContain('episode_save')
      for (const h of await agente.herramientas()) expect(h.description ?? '').toContain('Cuándo usarla:')
      expect((await agente.prompts()).map((p) => p.name)).toEqual(expect.arrayContaining(['cerrar_sesion', 'consolidar']))

      const res = await agente.llamar('project_resolve', { repo_url: 'https://github.com/alba/atlas' })
      expect(res).toEqual({ ok: true, data: { project_id: m.atlas, name: 'Atlas', via: 'repositorio' } })
      const claveBea = await crearClave(m.bea, 'Claude Code', [await personal(m.bea)], 'write')
      const deBea = await new Agente(m.app, claveBea.secret).llamar('project_resolve', { repo_url: 'git@github.com:alba/atlas.git' })
      expect(deBea.ok && deBea.data.via).toBe('personal')

      // El gancho SessionStart de Claude Code, de verdad, en una carpeta con ese remoto.
      const dir = mkdtempSync(join(tmpdir(), 'cb-repo-'))
      await ejecutar('git', ['init', '-q'], { cwd: dir })
      await ejecutar('git', ['remote', 'add', 'origin', 'git@github.com:alba/atlas.git'], { cwd: dir })
      await m.app.http.listen({ port: PUERTO, host: '127.0.0.1' })
      const url = `http://127.0.0.1:${PUERTO}`
      const deAlbaGancho = await gancho(dir, url, claveAlba.secret)
      expect(deAlbaGancho.code).toBe(0)
      expect(deAlbaGancho.stdout).toContain('Normas del repositorio Atlas')
      const deBeaGancho = await gancho(dir, url, claveBea.secret)
      expect(deBeaGancho.code).toBe(0)
      expect(deBeaGancho.stdout).not.toContain('Normas del repositorio Atlas')
      // Si el cerebro no responde, el agente sigue sin él y sin errores.
      const caido = await gancho(dir, `http://127.0.0.1:${PUERTO + 1}`, claveAlba.secret)
      expect(caido.code).toBe(0)
    } finally {
      await m.app.close()
    }
  })

  it('E19 La sesión de Alba se corta a la mitad y lo decidido hasta ahí ya está en el cerebro; su rastro solo lo ve ella', async () => {
    const m = await crearMundo()
    try {
      esperar(await m.alba.post(`/api/proyectos/${m.atlas}/repositorios`, { url: 'git@github.com:alba/atlas.git' }), 200)
      await darProyecto(m.alba, m.atlas, 'bea@ejemplo.es', 'read')
      const agente = await agenteDe(m, m.alba, 'write')
      const ses = await agente.llamar('session_start', { client: 'claude-code', repo_url: 'git@github.com:alba/atlas.git' })
      if (!ses.ok) throw new Error(`session_start: ${ses.error}`)
      expect(ses.data.project_id).toBe(m.atlas)
      expect(ses.data.save_project_id).toBe(m.atlas)
      const session_id = ses.data.session_id

      const clave = 'cb_' + 'A'.repeat(43)
      expect((await agente.llamar('trail_add', { session_id, text: `Quiero cambiar el despliegue <private>mi contraseña es pato123</private> con la clave ${clave}` })).ok).toBe(true)
      const e1 = await agente.llamar('episode_save', { session_id, topic: 'despliegue', title: 'Decisión: no desplegar en viernes', body: 'Decidimos no desplegar en viernes.' })
      const e2 = await agente.llamar('episode_save', { session_id, topic: 'despliegue', title: 'Decisión: no desplegar en viernes', body: 'Decidimos no desplegar en viernes ni en víspera de festivo.' })
      if (!e1.ok || !e2.ok) throw new Error('episode_save falló')
      expect(e1.data.created).toBe(true)
      expect(e2.data.created).toBe(false)
      expect(e2.data.document_id).toBe(e1.data.document_id)
      // La sesión se corta aquí: no hay session_end.

      expect(await buscar(m.bea, 'viernes')).toEqual([e1.data.document_id])
      const doc = esperar(await m.bea.get(`/api/documentos/${e1.data.document_id}`), 200)
      expect(doc.type).toBe('episodio')
      expect(doc.project_id).toBe(m.atlas)
      expect(doc.body).toContain('festivo')

      // El rastro de peticiones: solo Alba lo recupera, sin lo privado ni claves.
      const ctxAlba = await agente.llamar('context_get', { project_id: m.atlas })
      if (!ctxAlba.ok) throw new Error('context_get falló')
      expect(ctxAlba.data.recent_trail.join('\n')).toContain('Quiero cambiar el despliegue')
      expect(JSON.stringify(ctxAlba.data)).not.toContain('pato123')
      expect(JSON.stringify(ctxAlba.data)).not.toContain(clave)
      const agenteBea = await agenteDe(m, m.bea, 'write')
      const ctxBea = await agenteBea.llamar('context_get', { project_id: m.atlas })
      expect(ctxBea.ok && ctxBea.data.recent_trail).toEqual([])
      expect(await buscar(m.bea, 'Quiero cambiar')).toEqual([])

      // Bea solo lee Atlas: en ese repositorio sus episodios van a su cerebro personal.
      const sesBea = await agenteBea.llamar('session_start', { client: 'hermes', repo_url: 'https://github.com/alba/atlas.git' })
      expect(sesBea.ok && sesBea.data.project_id).toBe(m.atlas)
      expect(sesBea.ok && sesBea.data.save_project_id).toBe(await personal(m.bea))
    } finally {
      await m.app.close()
    }
  })
})
