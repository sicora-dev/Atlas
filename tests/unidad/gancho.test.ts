// F20 · Gancho de Claude Code de verdad (node + git) contra la app escuchando en un puerto libre (B4): cada evento hace lo
// suyo y, si el cerebro no responde o falta la clave, sale con 0 y sin texto. B3: lo copiado sin el agente va al rastro
// privado (G1), una clave de solo lectura trae el contexto (I2) y cada gancho tiene 3 s en total (m3). B3b: tras un fallo
// de red o un tiempo agotado, 60 s sin llamar al cerebro (marca en la carpeta de estado, por dirección y clave).
// B4: Stop solo recuerda tras 10 peticiones sin episode_save (m3) y la marca de pausa no guarda la clave (m5).
// B5 (revisión B4, m2): Stop reconoce mcp__cerebro__episode_save también fuera de un múltiplo de 10 (mata G04).
// B6: el producto se llama Atlas: atlas-gancho.mjs con ATLAS_URL y ATLAS_CLAVE; cerebro-gancho.mjs, CEREBRO_URL,
// CEREBRO_CLAVE y mcp__cerebro__* siguen valiendo para quien lo tenía conectado con el nombre de antes.
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { BrainApp } from '../../src/dominio/tipos.js'
import { claveDe, doc, llamar, montarMcp, T0 } from './mcp-apoyo.js'

const ejecutar = promisify(execFile)
const GANCHO = fileURLToPath(new URL('../../kit/claude-code/atlas-gancho.mjs', import.meta.url))
const GANCHO_ANTERIOR = fileURLToPath(new URL('../../kit/claude-code/cerebro-gancho.mjs', import.meta.url))
/** El nombre de antes como nombre del producto: «company-brain» o «cerebro» que no sea «cerebro personal» (B6). */
const NOMBRE_VIEJO = /company[-_ ]?brain|cerebro(?! personal)/i
let URL_CEREBRO = ''
/** Un puerto sin nadie escuchando: la conexión se rechaza al momento. */
const SIN_CEREBRO = 'http://127.0.0.1:9'
const direccion = (s: Server) => `http://127.0.0.1:${(s.address() as AddressInfo).port}`
let app: BrainApp
let clave: string
let repo: string

async function gancho(evento: string, entrada: object, env: Record<string, string | undefined> = {}, script = GANCHO): Promise<{ code: number; stdout: string }> {
  const variables = { ATLAS_URL: URL_CEREBRO, ATLAS_CLAVE: clave, CEREBRO_URL: undefined, CEREBRO_CLAVE: undefined }
  const hijo = ejecutar(process.execPath, [script, evento], { cwd: repo, env: { ...process.env, ...variables, ...env }, timeout: 20_000 })
  hijo.child.stdin?.end(JSON.stringify({ cwd: repo, ...entrada }))
  try {
    return { code: 0, stdout: (await hijo).stdout }
  } catch (e) {
    const err = e as { code?: number; stdout?: string }
    return { code: typeof err.code === 'number' ? err.code : 1, stdout: err.stdout ?? '' }
  }
}
const contar = async (sql: string, p: unknown[] = []) => (await app.db.query(sql, p)).length
/** Archivo de la pausa del gancho para una dirección y una clave (mismo nombre que calcula el gancho). */
const archivoPausa = (url: string, k = clave) => join(tmpdir(), 'cerebro-gancho', `pausa-${createHash('sha256').update(`${url}\n${k}`).digest('hex').slice(0, 32)}.json`)
/** Herramientas que le llegan al cerebro de pega, en orden. */
const llegadas: string[] = []

/** Cerebro de pega en un puerto libre que contesta a cada herramienta tras `retrasoMs`. */
async function cerebroLento(retrasoMs: number): Promise<Server> {
  const respuestas: Record<string, unknown> = {
    project_resolve: { project_id: 'atlas', name: 'Atlas', via: 'repositorio' },
    session_start: { session_id: 's-lento', project_id: 'atlas', save_project_id: 'atlas' },
    context_get: { project_id: 'atlas', pinned: [], stable: [], episodes: [], neighbors: [], recent_trail: [] },
    trail_add: { recorded: true },
    document_search: { results: [], next_cursor: null },
  }
  const s = createServer((req, res) => {
    let cuerpo = ''
    req.on('data', (c) => (cuerpo += c))
    req.on('end', () => {
      llegadas.push(JSON.parse(cuerpo).params.name as string)
      setTimeout(() => {
        const nombre = JSON.parse(cuerpo).params.name as string
        if (req.socket.destroyed) return
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ jsonrpc: '2.0', id: 1, result: { content: [], structuredContent: respuestas[nombre] } }))
      }, retrasoMs)
    })
  })
  await new Promise<void>((ok) => s.listen(0, '127.0.0.1', ok))
  return s
}

// Cada prueba empieza sin pausa para la clave común (una prueba anterior puede haberla dejado sin cerebro).
beforeEach(() => {
  for (const url of [URL_CEREBRO, SIN_CEREBRO]) if (clave) rmSync(archivoPausa(url), { force: true })
})

beforeAll(async () => {
  app = await montarMcp()
  await app.db.query("INSERT INTO project_repositories VALUES ('atlas', 'github.com/alba/atlas', $1)", [T0])
  await app.db.query("INSERT INTO project_grants VALUES ('atlas', 'bea', 'write', $1)", [T0])
  await doc(app, 'alba', 'atlas', 'guia', 'Normas del repositorio Atlas', 'Las pruebas se lanzan con scripts/check.sh.')
  clave = await claveDe(app, 'alba', ['atlas', 'palba'], 'write')
  repo = mkdtempSync(join(tmpdir(), 'cb-gancho-'))
  await ejecutar('git', ['init', '-q'], { cwd: repo })
  await ejecutar('git', ['remote', 'add', 'origin', 'git@github.com:alba/atlas.git'], { cwd: repo })
  URL_CEREBRO = await app.http.listen({ port: 0, host: '127.0.0.1' })
})
afterAll(async () => {
  await app.close()
})

describe('gancho de Claude Code', () => {
  it('SessionStart trae el contexto del proyecto del repositorio y abre una sola sesión aunque se repita', async () => {
    const sesion = randomUUID()
    const r = await gancho('session-start', { hook_event_name: 'SessionStart', source: 'startup', session_id: sesion })
    expect(r.code).toBe(0)
    expect(r.stdout.includes('Normas del repositorio Atlas')).toBe(true)
    expect(r.stdout.includes('Proyecto: Atlas (repositorio).')).toBe(true)
    const otra = await gancho('session-start', { hook_event_name: 'SessionStart', source: 'compact', session_id: sesion })
    expect(otra.stdout.includes('Se acaba de compactar')).toBe(true)
    expect(await contar("SELECT 1 FROM agent_sessions WHERE client = 'claude_code' AND project_id = 'atlas'")).toBe(1)
  })

  it('UserPromptSubmit apunta la petición limpia en el rastro y trae lo relevante; PreCompact y SubagentStop van al rastro, no a episodios', async () => {
    const sesion = randomUUID()
    await gancho('session-start', { source: 'startup', session_id: sesion })
    const r = await gancho('user-prompt-submit', { session_id: sesion, prompt: 'normas del repositorio <private>pin 4321</private>' })
    expect(r.stdout.includes('Normas del repositorio Atlas')).toBe(true)
    expect(await app.db.query('SELECT text FROM session_trail ORDER BY id DESC LIMIT 1')).toEqual([{ text: 'normas del repositorio' }])
    const transcript = join(repo, 't.jsonl')
    writeFileSync(transcript, [{ type: 'user', message: { content: 'Arregla el despliegue' } }, { type: 'assistant', message: { content: [{ type: 'text', text: 'Hecho: caché vaciada.' }] } }].map((x) => JSON.stringify(x)).join('\n'))
    await gancho('pre-compact', { session_id: sesion, trigger: 'auto', transcript_path: transcript })
    await gancho('subagent-stop', { session_id: sesion, agent_id: 'a1', agent_type: 'Explore', last_assistant_message: 'El fallo estaba en la caché.' })
    expect(await contar('SELECT 1 FROM session_episodes')).toBe(0)
    const rastro = (await app.db.query<{ text: string }>('SELECT text FROM session_trail ORDER BY id')).map((t) => t.text)
    expect(rastro.slice(-2)).toEqual(['Antes de compactar (auto).\n\nÚltima respuesta del agente:\nHecho: caché vaciada.', 'Resultado del subagente Explore:\nEl fallo estaba en la caché.'])
  })

  it('Stop no salta tras la primera respuesta: solo con 10 peticiones sin episode_save, una vez por tramo de 10 (B4, m3); SessionEnd cierra', async () => {
    const sesion = randomUUID()
    await gancho('session-start', { source: 'startup', session_id: sesion })
    const transcript = join(repo, `stop-${sesion}.jsonl`)
    const lineas: object[] = []
    const peticiones = (n: number) => {
      for (let i = 0; i < n; i++) lineas.push({ type: 'user', message: { content: `petición ${lineas.length}` } }, { type: 'assistant', message: { content: [{ type: 'text', text: 'Hecho.' }] } })
    }
    const resultado = { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: 'ok' }] } }
    const guarda = { type: 'assistant', message: { content: [{ type: 'tool_use', id: 't1', name: 'mcp__cerebro__episode_save', input: {} }] } }
    const stop = async (activo = false) => {
      writeFileSync(transcript, lineas.map((x) => JSON.stringify(x)).join('\n'))
      const r = await gancho('stop', { session_id: sesion, stop_hook_active: activo, transcript_path: transcript })
      return r.stdout === '' ? 'calla' : (JSON.parse(r.stdout) as { decision: string }).decision
    }
    peticiones(1)
    expect(await stop()).toBe('calla')
    peticiones(8)
    lineas.push(resultado)
    expect(await stop()).toBe('calla')
    peticiones(1)
    expect([await stop(true), await stop(), await stop()]).toEqual(['calla', 'block', 'calla'])
    peticiones(9)
    expect(await stop()).toBe('calla')
    peticiones(1)
    expect(await stop()).toBe('block')
    lineas.push(guarda, resultado)
    peticiones(9)
    expect(await stop()).toBe('calla')
    peticiones(1)
    expect(await stop()).toBe('block')
    const fin = await gancho('session-end', { session_id: sesion, reason: 'prompt_input_exit' })
    expect(fin.code).toBe(0)
    expect(await contar("SELECT 1 FROM agent_sessions WHERE ended_at IS NOT NULL")).toBe(1)
    expect(await contar('SELECT 1 FROM session_episodes')).toBe(0)
    expect(await contar("SELECT 1 FROM session_trail WHERE text = 'Sesión de Claude Code cerrada (prompt_input_exit).'")).toBe(1)
    expect((await gancho('stop', { session_id: sesion })).stdout).toBe('')
  })

  it('B5 (revisión B4, m2): Stop reconoce mcp__cerebro__episode_save aunque el guardado no caiga en un múltiplo de 10', async () => {
    const sesion = randomUUID()
    await gancho('session-start', { source: 'startup', session_id: sesion })
    const transcript = join(repo, `stop-g04-${sesion}.jsonl`)
    const lineas: object[] = []
    const peticiones = (n: number) => {
      for (let i = 0; i < n; i++) lineas.push({ type: 'user', message: { content: `petición ${lineas.length}` } }, { type: 'assistant', message: { content: [{ type: 'text', text: 'Hecho.' }] } })
    }
    const stop = async () => {
      writeFileSync(transcript, lineas.map((x) => JSON.stringify(x)).join('\n'))
      const r = await gancho('stop', { session_id: sesion, stop_hook_active: false, transcript_path: transcript })
      return r.stdout === '' ? 'calla' : (JSON.parse(r.stdout) as { reason: string }).reason.slice(0, 31)
    }
    peticiones(13)
    lineas.push({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 't1', name: 'mcp__cerebro__episode_save', input: {} }] } })
    lineas.push({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: 'ok' }] } })
    peticiones(9)
    expect(await stop()).toBe('calla')
    peticiones(1)
    expect(await stop()).toBe('Llevas 10 peticiones sin guarda')
  })

  it('B6: Stop reconoce también mcp__atlas__episode_save, y su aviso nombra Atlas', async () => {
    const sesion = randomUUID()
    await gancho('session-start', { source: 'startup', session_id: sesion })
    const transcript = join(repo, `stop-atlas-${sesion}.jsonl`)
    const lineas: object[] = []
    const peticiones = (n: number) => {
      for (let i = 0; i < n; i++) lineas.push({ type: 'user', message: { content: `petición ${lineas.length}` } }, { type: 'assistant', message: { content: [{ type: 'text', text: 'Hecho.' }] } })
    }
    const stop = async () => {
      writeFileSync(transcript, lineas.map((x) => JSON.stringify(x)).join('\n'))
      const r = await gancho('stop', { session_id: sesion, stop_hook_active: false, transcript_path: transcript })
      return r.stdout === '' ? 'calla' : (JSON.parse(r.stdout) as { reason: string }).reason
    }
    peticiones(13)
    lineas.push({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 't1', name: 'mcp__atlas__episode_save', input: {} }] } })
    lineas.push({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: 'ok' }] } })
    peticiones(9)
    expect(await stop()).toBe('calla')
    peticiones(1)
    const aviso = await stop()
    expect([aviso.startsWith('Llevas 10 peticiones sin guardar nada en Atlas. Si hubo'), NOMBRE_VIEJO.test(aviso)]).toEqual([true, false])
  })

  it('B6: ATLAS_URL y ATLAS_CLAVE mandan; sin ellas valen CEREBRO_URL y CEREBRO_CLAVE, también por cerebro-gancho.mjs; los textos nombran Atlas', async () => {
    const viejas = { ATLAS_URL: undefined, ATLAS_CLAVE: undefined, CEREBRO_URL: URL_CEREBRO, CEREBRO_CLAVE: clave }
    const inicio = '## Atlas (memoria compartida del equipo)\nProyecto: Atlas (repositorio).\nsession_id de Atlas para episode_save y session_end: '
    const nuevas = await gancho('session-start', { source: 'startup', session_id: randomUUID() })
    const conViejas = await gancho('session-start', { source: 'startup', session_id: randomUUID() }, viejas)
    const porElAnterior = await gancho('session-start', { source: 'startup', session_id: randomUUID() }, viejas, GANCHO_ANTERIOR)
    for (const r of [nuevas, conViejas, porElAnterior]) {
      expect([r.code, r.stdout.startsWith(inicio), r.stdout.includes('Normas del repositorio Atlas'), NOMBRE_VIEJO.test(r.stdout)]).toEqual([0, true, true, false])
    }
    // Con las dos, mandan las nuevas: una ATLAS_URL sin nadie detrás o una ATLAS_CLAVE inventada dejan sin texto.
    expect(await gancho('session-start', { source: 'startup', session_id: randomUUID() }, { ...viejas, ATLAS_URL: SIN_CEREBRO })).toEqual({ code: 0, stdout: '' })
    expect(await gancho('session-start', { source: 'startup', session_id: randomUUID() }, { ...viejas, ATLAS_CLAVE: `cb_${'N'.repeat(43)}` })).toEqual({ code: 0, stdout: '' })
    const relevante = await gancho('user-prompt-submit', { session_id: randomUUID(), prompt: 'normas del repositorio' }, viejas)
    expect([relevante.stdout.startsWith('De Atlas (puede servir para esta petición):\n'), relevante.stdout.includes('Normas del repositorio Atlas'), NOMBRE_VIEJO.test(relevante.stdout)]).toEqual([true, true, false])
  })

  it('sin cerebro, sin clave o con la clave mal: código 0 y sin texto', async () => {
    const sesion = randomUUID()
    expect(await gancho('session-start', { source: 'startup', session_id: sesion }, { ATLAS_URL: SIN_CEREBRO })).toEqual({ code: 0, stdout: '' })
    expect(await gancho('session-start', { source: 'startup', session_id: sesion }, { ATLAS_CLAVE: undefined })).toEqual({ code: 0, stdout: '' })
    // Una clave inventada da 401: es un error HTTP, no de red, y no deja pausa. La clave es fija: se quita antes la marca
    // que haya dejado otra pasada (p. ej. una mutación que pausaba con el 401).
    const inventada = `cb_${'B'.repeat(43)}`
    rmSync(archivoPausa(URL_CEREBRO, inventada), { force: true })
    expect(await gancho('user-prompt-submit', { session_id: sesion, prompt: 'normas' }, { ATLAS_CLAVE: inventada })).toEqual({ code: 0, stdout: '' })
    expect(() => readFileSync(archivoPausa(URL_CEREBRO, inventada))).toThrow()
  })

  it('G1: la petición privada de Bea y la última respuesta de su agente no llegan a ningún documento al compactar, terminar un subagente o cerrar', async () => {
    const como = { ATLAS_CLAVE: await claveDe(app, 'bea', ['atlas', 'pbea'], 'write') }
    const sesion = randomUUID()
    const PETICION = 'Estoy de baja por ansiedad y busco otro trabajo; arregla el test de login'
    const RESPUESTA = 'He arreglado el test de login y no diré nada de la baja.'
    expect((await gancho('session-start', { source: 'startup', session_id: sesion }, como)).stdout.includes('Proyecto: Atlas (repositorio).')).toBe(true)
    await gancho('user-prompt-submit', { session_id: sesion, prompt: PETICION }, como)
    const transcript = join(repo, 'bea.jsonl')
    writeFileSync(transcript, [{ type: 'user', message: { content: PETICION } }, { type: 'assistant', message: { content: [{ type: 'text', text: RESPUESTA }] } }].map((x) => JSON.stringify(x)).join('\n'))
    await gancho('pre-compact', { session_id: sesion, trigger: 'manual', transcript_path: transcript }, como)
    await gancho('subagent-stop', { session_id: sesion, agent_id: 'b1', agent_type: 'Explore', last_assistant_message: RESPUESTA }, como)
    await gancho('session-end', { session_id: sesion, reason: 'logout', transcript_path: transcript }, como)
    expect(await contar("SELECT 1 FROM documents WHERE title || ' ' || body LIKE '%ansiedad%' OR title || ' ' || body LIKE '%no diré nada%'")).toBe(0)
    const alba = await llamar(app, await claveDe(app, 'alba', ['atlas', 'palba'], 'read'), 'document_search', { q: 'ansiedad baja login' })
    expect(alba.ok && alba.data.results).toEqual([])
    expect(await contar("SELECT 1 FROM session_trail WHERE user_id = 'bea' AND text LIKE '%no diré nada%'")).toBe(3)
  })

  it('I2: con una clave de solo lectura, SessionStart trae el contexto y UserPromptSubmit lo relevante, sin abrir sesión', async () => {
    const como = { ATLAS_CLAVE: await claveDe(app, 'alba', ['atlas', 'palba'], 'read') }
    const sesion = randomUUID()
    const antes = await contar('SELECT 1 FROM agent_sessions')
    const r = await gancho('session-start', { source: 'startup', session_id: sesion }, como)
    expect([r.code, r.stdout.includes('Normas del repositorio Atlas'), r.stdout.includes('Clave de solo lectura')]).toEqual([0, true, true])
    expect((await gancho('session-start', { source: 'compact', session_id: sesion }, como)).stdout.includes('Normas del repositorio Atlas')).toBe(true)
    expect((await gancho('user-prompt-submit', { session_id: sesion, prompt: 'normas del repositorio' }, como)).stdout.includes('Normas del repositorio Atlas')).toBe(true)
    expect(await contar('SELECT 1 FROM agent_sessions')).toBe(antes)
  })

  it('m3: con un cerebro que tarda 2,5 s en cada respuesta, SessionStart y UserPromptSubmit acaban antes de 3,9 s', async () => {
    const lento = await cerebroLento(2500)
    try {
      const url = direccion(lento)
      const sesion = randomUUID()
      let t = Date.now()
      const r = await gancho('session-start', { source: 'startup', session_id: sesion }, { ATLAS_URL: url })
      const inicio = Date.now() - t
      // Estado de una sesión ya abierta (mismo nombre que da el gancho): así UserPromptSubmit hace sus dos llamadas.
      const carpeta = join(tmpdir(), 'cerebro-gancho')
      mkdirSync(carpeta, { recursive: true, mode: 0o700 })
      const nombre = createHash('sha256').update(`${url}\n${clave}\n${sesion}`).digest('hex').slice(0, 32)
      writeFileSync(join(carpeta, `${nombre}.json`), JSON.stringify({ session_id: 's-lento', project_id: 'atlas', avisado: false }), { mode: 0o600 })
      // SessionStart agotó su tiempo y dejó la pausa (B3b); se quita para medir también el tope de UserPromptSubmit.
      rmSync(archivoPausa(url), { force: true })
      t = Date.now()
      const u = await gancho('user-prompt-submit', { session_id: sesion, prompt: 'normas' }, { ATLAS_URL: url })
      const peticion = Date.now() - t
      expect([r.code, u.code, inicio < 3900, peticion < 3900]).toEqual([0, 0, true, true])
    } finally {
      lento.closeAllConnections()
      await new Promise<void>((ok) => lento.close(() => ok()))
    }
  })

  it('pausa: tras un tiempo agotado no vuelve a llamar al cerebro en 60 s; con la pausa vencida, sí', async () => {
    const lento = await cerebroLento(3500)
    try {
      const url = direccion(lento)
      const sesion = randomUUID()
      llegadas.length = 0
      expect(await gancho('session-start', { source: 'startup', session_id: sesion }, { ATLAS_URL: url })).toEqual({ code: 0, stdout: '' })
      expect(llegadas).toEqual(['project_resolve'])
      const hasta = Number(JSON.parse(readFileSync(archivoPausa(url), 'utf8')).hasta)
      expect(hasta - Date.now() > 50_000 && hasta - Date.now() <= 60_000).toBe(true)
      // m5: la marca no guarda la clave, ni en su nombre ni dentro, y solo la lee su dueño.
      const marca = readFileSync(archivoPausa(url), 'utf8')
      expect([marca.includes(clave), marca.includes('cb_'), archivoPausa(url).includes(clave), statSync(archivoPausa(url)).mode & 0o777]).toEqual([false, false, false, 0o600])
      const t = Date.now()
      expect(await gancho('user-prompt-submit', { session_id: sesion, prompt: 'normas' }, { ATLAS_URL: url })).toEqual({ code: 0, stdout: '' })
      expect(await gancho('session-start', { source: 'startup', session_id: sesion }, { ATLAS_URL: url })).toEqual({ code: 0, stdout: '' })
      expect([Date.now() - t < 2500, llegadas]).toEqual([true, ['project_resolve']])
      writeFileSync(archivoPausa(url), JSON.stringify({ hasta: Date.now() - 1 }))
      await gancho('session-start', { source: 'startup', session_id: sesion }, { ATLAS_URL: url })
      expect(llegadas).toEqual(['project_resolve', 'project_resolve'])
    } finally {
      lento.closeAllConnections()
      await new Promise<void>((ok) => lento.close(() => ok()))
    }
  })
})
