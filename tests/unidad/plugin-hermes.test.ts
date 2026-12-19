// F28 · Plugin de Hermes de verdad (python3, solo biblioteca estándar) contra la app escuchando en un puerto libre (B4):
// lo que copia sin el agente va al rastro privado de su autor (revisión B2, G1) y una clave de solo lectura trae el
// contexto en cada turno (revisión B2, I2). HERMES_HOME apunta a una carpeta vacía: nunca lee el .env de quien prueba.
import { execFile } from 'node:child_process'
import { mkdtempSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { BrainApp } from '../../src/dominio/tipos.js'
import { claveDe, doc, llamar, montarMcp, T0 } from './mcp-apoyo.js'

const ejecutar = promisify(execFile)
const PLUGIN = fileURLToPath(new URL('../../kit/hermes/atlas/__init__.py', import.meta.url))
/** El nombre de antes como nombre del producto: «company-brain» o «cerebro» que no sea «cerebro personal» (B6). */
const NOMBRE_VIEJO = /company[-_ ]?brain|cerebro(?! personal)/i
const ARRANQUE = `
import importlib.util, os, sys
s = importlib.util.spec_from_file_location('atlas', sys.argv[1]); m = importlib.util.module_from_spec(s); s.loader.exec_module(m)
class Ctx:
    def session_cwd(self): return sys.argv[2]
c = m.Cerebro(Ctx())
exec(sys.argv[3])
`
let app: BrainApp
let repo: string
let casa: string
let url: string

/** Lanza el plugin con la clave dada y ejecuta \`guion\` (Python, con \`c\` = el plugin); devuelve lo que imprime. Asíncrono: la app
 *  responde desde este mismo proceso. */
async function plugin(clave: string, guion: string, extra: Record<string, string> = {}): Promise<string> {
  const env = { PATH: process.env.PATH ?? '', HOME: casa, HERMES_HOME: casa, PYTHONDONTWRITEBYTECODE: '1', ATLAS_URL: url, ATLAS_CLAVE: clave, ...extra }
  return (await ejecutar('python3', ['-c', ARRANQUE, PLUGIN, repo, guion], { cwd: repo, env, timeout: 30_000 })).stdout
}

beforeAll(async () => {
  app = await montarMcp()
  await app.db.query("INSERT INTO project_repositories VALUES ('atlas', 'github.com/alba/atlas', $1)", [T0])
  await app.db.query("INSERT INTO project_grants VALUES ('atlas', 'bea', 'write', $1)", [T0])
  await doc(app, 'alba', 'atlas', 'guia', 'Normas del repositorio Atlas', 'Las pruebas se lanzan con scripts/check.sh.')
  repo = mkdtempSync(join(tmpdir(), 'cb-hermes-'))
  casa = mkdtempSync(join(tmpdir(), 'cb-hermes-casa-'))
  await ejecutar('git', ['init', '-q'], { cwd: repo })
  await ejecutar('git', ['remote', 'add', 'origin', 'git@github.com:alba/atlas.git'], { cwd: repo })
  url = await app.http.listen({ port: 0, host: '127.0.0.1' })
})
afterAll(async () => {
  await app.close()
})

describe('plugin de Hermes contra la app', () => {
  it('G1: la petición privada de Bea y la última respuesta de su agente no llegan a ningún documento al compactar, terminar un subagente o cerrar', async () => {
    const claveBea = await claveDe(app, 'bea', ['atlas', 'pbea'], 'write')
    const salida = await plugin(
      claveBea,
      `
p, a = os.environ['PETICION'], os.environ['RESPUESTA']
r = c.pre_llm_call(session_id='h1', user_message=p, is_first_turn=True)
print('contexto:', 'Proyecto: Atlas.' in (r or {}).get('context', ''))
c.post_llm_call(session_id='h1', user_message=p, assistant_response=a)
c.post_compaction(session_id='h2', old_session_id='h1')
c.subagent_stop(parent_session_id='h2', child_session_id='c1', child_role='leaf', child_summary=a)
c.on_session_finalize(session_id='h2')
`,
      { PETICION: 'Estoy de baja por ansiedad y busco otro trabajo; arregla el test de login', RESPUESTA: 'He arreglado el test de login y no diré nada de la baja.' },
    )
    expect(salida.trim()).toBe('contexto: True')
    const filas = await app.db.query("SELECT 1 FROM documents WHERE title || ' ' || body LIKE '%ansiedad%' OR title || ' ' || body LIKE '%no diré nada%'")
    expect(filas.length).toBe(0)
    const alba = await llamar(app, await claveDe(app, 'alba', ['atlas', 'palba'], 'read'), 'document_search', { q: 'ansiedad baja login' })
    expect(alba.ok && alba.data.results).toEqual([])
    const rastro = await app.db.query("SELECT 1 FROM session_trail WHERE user_id = 'bea' AND text LIKE '%no diré nada%'")
    expect(rastro.length).toBe(3)
  })

  it('I2: con una clave de solo lectura, el contexto llega en el primer turno y lo relevante en el siguiente', async () => {
    const lectura = await claveDe(app, 'alba', ['atlas', 'palba'], 'read')
    const antes = (await app.db.query('SELECT 1 FROM agent_sessions')).length
    const salida = await plugin(
      lectura,
      `
for t in (1, 2):
    r = c.pre_llm_call(session_id='h', user_message='normas del repositorio', is_first_turn=(t == 1))
    print(t, 'Normas del repositorio Atlas' in str(r))
`,
    )
    expect(salida.trim().split('\n')).toEqual(['1 True', '2 True'])
    expect((await app.db.query('SELECT 1 FROM agent_sessions')).length).toBe(antes)
  })
  it('B6: con los nombres de antes (CEREBRO_URL y CEREBRO_CLAVE) el plugin trae el contexto, y lo que añade al turno nombra Atlas', async () => {
    const lectura = await claveDe(app, 'alba', ['atlas', 'palba'], 'read')
    const guion = `
import json
print(json.dumps([c.pre_llm_call(session_id='v', user_message='normas del repositorio', is_first_turn=True), m._config()[1] == os.environ['CEREBRO_CLAVE']]))
`
    const [r, conLaDeAntes] = JSON.parse(await plugin('', guion, { ATLAS_URL: '', ATLAS_CLAVE: '', CEREBRO_URL: url, CEREBRO_CLAVE: lectura })) as [{ context: string }, boolean]
    expect([conLaDeAntes, r.context.startsWith('## Atlas (memoria compartida del equipo)\nProyecto: Atlas.\n'), r.context.includes('Normas del repositorio Atlas'), NOMBRE_VIEJO.test(r.context)]).toEqual([true, true, true, false])
  })
  it('B4: tras una recarga del plugin (otro proceso, mismo perfil), on_session_finalize cierra la sesión que abrió el anterior', async () => {
    const clave = await claveDe(app, 'alba', ['atlas', 'palba'], 'write')
    const perfil = mkdtempSync(join(tmpdir(), 'cb-hermes-perfil-'))
    const registrar = `
hooks = {}
class R(Ctx):
    def register_hook(self, n, f): hooks[n] = f
m.register(R())
`
    const antes = await app.db.query("SELECT 1 FROM agent_sessions WHERE client = 'hermes' AND user_id = 'alba'")
    await plugin(clave, `${registrar}print(hooks['pre_llm_call'](session_id='h-recarga', user_message='normas', is_first_turn=True) is not None)`, { HERMES_HOME: perfil })
    const archivo = join(perfil, 'atlas', 'sesiones.json')
    expect([statSync(archivo).mode & 0o777, readFileSync(archivo, 'utf8').includes(clave)]).toEqual([0o600, false])
    await plugin(clave, `${registrar}hooks['on_session_finalize'](session_id='h-recarga')`, { HERMES_HOME: perfil })
    const sesiones = await app.db.query<{ end_reason: string | null }>("SELECT end_reason FROM agent_sessions WHERE client = 'hermes' AND user_id = 'alba'")
    expect([sesiones.length - antes.length, sesiones.map((s) => s.end_reason).filter((r) => r === 'cliente').length]).toEqual([1, 1])
    expect(JSON.parse(readFileSync(archivo, 'utf8'))).toEqual({})
  })
})
