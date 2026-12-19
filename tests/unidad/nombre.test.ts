// B6 · El producto se llama Atlas: ningún texto que llega a un agente o a una persona lo nombra «el cerebro» ni
// «company-brain». Recorre las instrucciones MCP, el nombre del servidor, las descripciones de las herramientas, los prompts,
// el kit de los dos agentes con los archivos que descarga, lo que inyectan el gancho de Claude Code y el plugin de Hermes,
// los errores de arranque (también los de la consola) y el despliegue. «Cerebro personal», el espacio privado de cada
// persona, sí puede salir. Las direcciones de prueba (https://cerebro.prueba) son datos internos y no se miran.
import { execFile } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { kitConexion, TEXTO_AGENTS } from '../../src/dominio/kit.js'
import type { BrainApp } from '../../src/dominio/tipos.js'
import { configuracionDesdeEntorno } from '../../src/servidor.js'
import { claveDe, doc, montarMcp, rpc, T0 } from './mcp-apoyo.js'

const ejecutar = promisify(execFile)
const raiz = (ruta: string) => fileURLToPath(new URL(`../../${ruta}`, import.meta.url))
/** El nombre de antes como nombre del producto: «company-brain» o «cerebro» que no sea «cerebro personal». */
const NOMBRE_VIEJO = /company[-_ ]?brain|cerebro(?! personal)/i
let app: BrainApp
let url = ''
let repo = ''

beforeAll(async () => {
  app = await montarMcp()
  await app.db.query("INSERT INTO project_repositories VALUES ('atlas', 'github.com/alba/atlas', $1)", [T0])
  await doc(app, 'alba', 'atlas', 'guia', 'Normas del repositorio Atlas', 'Las pruebas se lanzan con scripts/check.sh.')
  repo = mkdtempSync(join(tmpdir(), 'cb-nombre-'))
  await ejecutar('git', ['init', '-q'], { cwd: repo })
  await ejecutar('git', ['remote', 'add', 'origin', 'git@github.com:alba/atlas.git'], { cwd: repo })
  url = await app.http.listen({ port: 0, host: '127.0.0.1' })
})
afterAll(async () => {
  await app.close()
})

/** Lo que imprime el gancho de Claude Code en un evento, con las variables de Atlas. */
async function gancho(evento: string, entrada: object, clave: string): Promise<string> {
  const variables = { ATLAS_URL: url, ATLAS_CLAVE: clave, CEREBRO_URL: undefined, CEREBRO_CLAVE: undefined }
  const hijo = ejecutar(process.execPath, [raiz('kit/claude-code/atlas-gancho.mjs'), evento], { cwd: repo, env: { ...process.env, ...variables }, timeout: 20_000 })
  hijo.child.stdin?.end(JSON.stringify({ cwd: repo, ...entrada }))
  return (await hijo).stdout
}

/** Lo que el plugin de Hermes añade a los turnos: primer turno, búsqueda y aviso tras compactar. */
async function plugin(clave: string): Promise<string> {
  const casa = mkdtempSync(join(tmpdir(), 'cb-nombre-casa-'))
  const guion = `
import importlib.util, json, sys
s = importlib.util.spec_from_file_location('atlas', sys.argv[1]); m = importlib.util.module_from_spec(s); s.loader.exec_module(m)
class Ctx:
    def session_cwd(self): return sys.argv[2]
c = m.Cerebro(Ctx())
salida = [c.pre_llm_call(session_id='h1', user_message='normas del repositorio', is_first_turn=True)]
c.post_compaction(session_id='h1')
salida.append(c.pre_llm_call(session_id='h1', user_message='normas'))
print(json.dumps(salida, ensure_ascii=False))
`
  const env = { PATH: process.env.PATH ?? '', HOME: casa, HERMES_HOME: casa, PYTHONDONTWRITEBYTECODE: '1', ATLAS_URL: url, ATLAS_CLAVE: clave }
  return (await ejecutar('python3', ['-c', guion, raiz('kit/hermes/atlas/__init__.py'), repo], { cwd: repo, env, timeout: 30_000 })).stdout
}

describe('el producto se llama Atlas', () => {
  it('B6: ningún texto para un agente o una persona nombra el producto «el cerebro» ni «company-brain»', async () => {
    const escribe = await claveDe(app, 'alba', ['atlas', 'palba'], 'write')
    const lee = await claveDe(app, 'alba', ['atlas'], 'read')
    const textos: Record<string, string> = {}
    // MCP: instrucciones, nombre del servidor, las 17 herramientas y los dos prompts con su texto.
    const ini = (await rpc(app, escribe, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'p', version: '1' } })).m.result
    textos.instrucciones = ini.instructions
    textos.servidor = ini.serverInfo.name
    for (const h of (await rpc(app, escribe, 'tools/list', {})).m.result.tools as Array<{ name: string; description: string }>) textos[`herramienta ${h.name}`] = h.description
    for (const p of (await rpc(app, escribe, 'prompts/list', {})).m.result.prompts as Array<{ name: string; description: string }>) {
      textos[`prompt ${p.name}`] = `${p.description}\n${(await rpc(app, escribe, 'prompts/get', { name: p.name })).m.result.messages[0].content.text}`
    }
    // El kit de los dos agentes y los archivos que descarga.
    textos.kit = JSON.stringify([kitConexion('claude_code', 'https://atlas.ejemplo.es'), kitConexion('hermes', 'https://atlas.ejemplo.es'), TEXTO_AGENTS])
    textos['hooks.json'] = readFileSync(raiz('kit/claude-code/hooks.json'), 'utf8')
    textos['plugin.yaml'] = readFileSync(raiz('kit/hermes/atlas/plugin.yaml'), 'utf8')
    // Lo que inyecta el gancho de Claude Code: inicio con clave de escritura y de lectura, petición y aviso de Stop.
    textos['gancho inicio'] = await gancho('session-start', { source: 'startup', session_id: 'nombre-1' }, escribe)
    textos['gancho lectura'] = await gancho('session-start', { source: 'startup', session_id: 'nombre-2' }, lee)
    textos['gancho petición'] = await gancho('user-prompt-submit', { session_id: 'nombre-1', prompt: 'normas del repositorio' }, escribe)
    const transcript = join(repo, 'diez.jsonl')
    writeFileSync(transcript, Array.from({ length: 10 }, (_, i) => JSON.stringify({ type: 'user', message: { content: `petición ${i}` } })).join('\n'))
    textos['gancho stop'] = await gancho('stop', { session_id: 'nombre-1', stop_hook_active: false, transcript_path: transcript }, escribe)
    // Lo que añade el plugin de Hermes.
    textos.plugin = await plugin(escribe)
    // Errores de arranque (la consola usa la misma configuración) y despliegue.
    textos.arranque = [{}, { PUBLIC_ORIGIN: 'https://atlas.ejemplo.es' }]
      .map((env) => {
        try {
          configuracionDesdeEntorno(env, '/app')
          return ''
        } catch (e) {
          return (e as Error).message
        }
      })
      .join('\n')
    for (const archivo of ['compose.yaml', 'Dockerfile', 'package.json', 'package-lock.json', 'REVIEW.md']) textos[archivo] = readFileSync(raiz(archivo), 'utf8')
    expect(Object.entries(textos).filter(([, t]) => NOMBRE_VIEJO.test(t)).map(([k]) => k)).toEqual([])
    // Y no pasa en vacío: estos textos nombran Atlas.
    const conAtlas = ['instrucciones', 'servidor', 'kit', 'hooks.json', 'plugin.yaml', 'gancho inicio', 'gancho lectura', 'gancho petición', 'gancho stop', 'plugin', 'arranque', 'compose.yaml', 'Dockerfile', 'package.json', 'REVIEW.md']
    expect(conAtlas.filter((k) => !/atlas/i.test(textos[k] ?? ''))).toEqual([])
    expect(Object.keys(textos).length).toBe(35)
  })
})
