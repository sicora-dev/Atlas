// F23 · Servidor de la web: kit de conexión, rastro de sesiones, archivos del kit y la web compilada desde el mismo proceso.
import { mkdtempSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { crearApp } from '../../src/app.js'
import { reescribirKitAnterior } from '../../src/http/web.js'
import type { BrainApp } from '../../src/dominio/tipos.js'

const T0 = new Date('2026-12-01T09:00:00.000Z')
const embedder = { model: 'nulo', dimensions: 1024, similarityThreshold: 0.5, embed: async () => [] }
const KIT = fileURLToPath(new URL('../../kit', import.meta.url))
/** El nombre de antes como nombre del producto: «company-brain» o «cerebro» que no sea «cerebro personal» (B6). */
const NOMBRE_VIEJO = /company[-_ ]?brain|cerebro(?! personal)/i
let app: BrainApp

async function montar(webDir?: string): Promise<string> {
  app = await crearApp({ database: { kind: 'pglite' }, embedder, clock: () => T0, publicOrigin: 'https://cerebro.prueba', autoIndex: false, webDir, kitDir: KIT })
  await app.console.createAdmin({ email: 'alba@ejemplo.es', display_name: 'Alba', password: 'alba-clave-1' })
  const r = await app.http.inject({ method: 'POST', url: '/api/sesion', payload: { email: 'alba@ejemplo.es', password: 'alba-clave-1' } })
  return /cb_sesion=[^;]+/.exec(String(r.headers['set-cookie']))?.[0] ?? ''
}
afterEach(async () => {
  await app.close()
})
const get = (url: string, cookie = '') => app.http.inject({ method: 'GET', url, headers: cookie ? { cookie } : {} })

describe('servidor de la web', () => {
  it('kit de Claude Code y de Hermes con las órdenes reales, la dirección de esta instalación y sin ninguna clave', async () => {
    const cookie = await montar()
    const cc = (await get('/api/kit/claude_code', cookie)).json() as Array<{ title: string; code: string; where?: string }>
    expect(cc.map((p) => p.title)).toEqual(['Conecta Claude Code a Atlas', 'Activa el recuerdo automático', 'Dile al agente que lo use', 'Comprueba que funciona'])
    expect(cc[0]?.code).toBe(`export ATLAS_URL="https://cerebro.prueba"\nexport ATLAS_CLAVE="pega-aquí-tu-clave"\nclaude mcp add --transport http --scope user atlas https://cerebro.prueba/mcp --header 'Authorization: Bearer \${ATLAS_CLAVE}'`)
    expect(cc[1]?.code).toContain('curl -fsS https://cerebro.prueba/kit/claude-code/atlas-gancho.mjs -o ~/.claude/atlas/atlas-gancho.mjs')
    expect(cc[2]?.where).toBe('CLAUDE.md')
    const hermes = (await get('/api/kit/hermes', cookie)).json() as Array<{ code: string; where?: string }>
    expect(hermes[0]?.code).toBe('hermes mcp add atlas --url https://cerebro.prueba/mcp')
    // B4 (prueba real, F6) y B5 (prueba real B4, F-B1): cambiar la clave sin reiniciar el gateway; basta con esperar 30 s y
    // /reload mcp now solo sirve en una conversación abierta, porque pide confirmación.
    const explicacion = (hermes[0] as { explanation?: string } | undefined)?.explanation ?? ''
    expect(['revoca la vieja', 'MCP_ATLAS_API_KEY de ~/.hermes/.env', 'Espera 30 segundos', 'vuelve a conectar solo', 'sin reiniciar el gateway', 'conversación de Hermes abierta', '/reload mcp now', '«Approve Once»'].filter((t) => !explicacion.includes(t))).toEqual([])
    expect(hermes[1]?.code).toBe("mkdir -p ~/.hermes/plugins/atlas\ncurl -fsS https://cerebro.prueba/kit/hermes/atlas/__init__.py -o ~/.hermes/plugins/atlas/__init__.py\ncurl -fsS https://cerebro.prueba/kit/hermes/atlas/plugin.yaml -o ~/.hermes/plugins/atlas/plugin.yaml\necho 'ATLAS_URL=https://cerebro.prueba' >> ~/.hermes/.env\nhermes plugins enable atlas")
    // B6: el kit nombra Atlas (la dirección de prueba no cuenta), cada archivo que descarga existe y hooks.json lanza el gancho
    // desde la carpeta donde lo deja el kit.
    expect(NOMBRE_VIEJO.test(JSON.stringify([cc, hermes]).replaceAll('https://cerebro.prueba', 'https://x'))).toBe(false)
    const descargas = [...JSON.stringify([cc, hermes]).matchAll(/https:\/\/cerebro\.prueba(\/kit\/[^\s"\\]+)/g)].map((d) => d[1] ?? '')
    expect(descargas).toEqual(['/kit/claude-code/atlas-gancho.mjs', '/kit/claude-code/hooks.json', '/kit/hermes/atlas/__init__.py', '/kit/hermes/atlas/plugin.yaml'])
    for (const d of descargas) expect([d, (await get(d)).statusCode]).toEqual([d, 200])
    expect((await get('/kit/claude-code/hooks.json')).body.split('node \\"$HOME/.claude/atlas/atlas-gancho.mjs\\"').length).toBe(7)
    expect(hermes[2]?.where).toBe('AGENTS.md')
    expect(JSON.stringify([cc, hermes])).not.toMatch(/cb_[A-Za-z0-9_-]{20,}/)
    expect((await get('/api/kit/claude_code')).statusCode).toBe(401)
    expect((await get('/api/kit/codex', cookie)).json()).toEqual({ error: 'INVALID' })
  })

  it('claude-code es sinónimo de claude_code en el kit', async () => {
    const cookie = await montar()
    const canonico = (await get('/api/kit/claude_code', cookie)).json()
    const sinonimo = await get('/api/kit/claude-code', cookie)
    expect([sinonimo.statusCode, sinonimo.json()]).toEqual([200, canonico])
  })

  it('el rastro de sesiones pide sesión y empieza vacío', async () => {
    const cookie = await montar()
    expect((await get('/api/sesiones')).statusCode).toBe(401)
    expect((await get('/api/sesiones', cookie)).json()).toEqual([])
  })

  it('sirve los archivos del kit en /kit/ y nada fuera de esa carpeta', async () => {
    await montar()
    const hooks = await get('/kit/claude-code/hooks.json')
    expect(hooks.statusCode).toBe(200)
    expect(Object.keys((hooks.json() as { hooks: object }).hooks)).toContain('SessionStart')
    expect((await get('/kit/hermes/atlas/plugin.yaml')).body.startsWith('name: atlas\n')).toBe(true)
    expect((await get('/kit/../package.json')).statusCode).toBe(404)
  })

  it('B6: las direcciones del kit de antes de Atlas sirven los mismos archivos que las nuevas; nada más de la carpeta de antes', async () => {
    await montar()
    const pares = [
      ['/kit/claude-code/cerebro-gancho.mjs', '/kit/claude-code/atlas-gancho.mjs'],
      ['/kit/hermes/cerebro/__init__.py', '/kit/hermes/atlas/__init__.py'],
      ['/kit/hermes/cerebro/plugin.yaml?v=1', '/kit/hermes/atlas/plugin.yaml'],
    ]
    for (const [viejo = '', nuevo = ''] of pares) {
      const [a, b] = [await get(viejo), await get(nuevo)]
      expect([viejo, a.statusCode, a.headers['content-type'], a.body]).toEqual([viejo, 200, b.headers['content-type'], b.body])
    }
    expect((await get('/kit/claude-code/cerebro-gancho.mjs')).body.includes('process.env.ATLAS_URL || process.env.CEREBRO_URL')).toBe(true)
    expect((await get('/kit/hermes/cerebro/otro.py')).statusCode).toBe(404)
    expect([reescribirKitAnterior('/kit/hermes/cerebro/plugin.yaml?v=1'), reescribirKitAnterior('/api/salud')]).toEqual(['/kit/hermes/atlas/plugin.yaml?v=1', '/api/salud'])
  })

  it('/kit/ no sigue enlaces simbólicos, ni a un archivo ni a una carpeta de fuera (revisión B2, m4)', async () => {
    const base = mkdtempSync(join(tmpdir(), 'cb-kit-'))
    const kit = join(base, 'kit')
    mkdirSync(join(base, 'fuera'), { recursive: true })
    mkdirSync(kit)
    writeFileSync(join(kit, 'a.txt'), 'del kit')
    writeFileSync(join(base, 'secreto.json'), '{"secreto":1}')
    writeFileSync(join(base, 'fuera', 'b.txt'), 'de fuera')
    symlinkSync(join(base, 'secreto.json'), join(kit, 'enlace.json'))
    symlinkSync(join(base, 'fuera'), join(kit, 'carpeta'))
    symlinkSync(join(kit, 'a.txt'), join(kit, 'dentro.txt'))
    app = await crearApp({ database: { kind: 'pglite' }, embedder, clock: () => T0, publicOrigin: 'https://cerebro.prueba', autoIndex: false, kitDir: kit })
    expect([(await get('/kit/a.txt')).statusCode, (await get('/kit/a.txt')).body]).toEqual([200, 'del kit'])
    expect([(await get('/kit/enlace.json')).statusCode, (await get('/kit/carpeta/b.txt')).statusCode, (await get('/kit/dentro.txt')).statusCode]).toEqual([404, 404, 404])
  })

  it('sirve la web compilada: index.html en cualquier ruta de la web, nunca en /api, /mcp ni /kit', async () => {
    const web = mkdtempSync(join(tmpdir(), 'cb-web-'))
    mkdirSync(join(web, 'assets'))
    writeFileSync(join(web, 'index.html'), '<!doctype html><title>Cerebro</title>')
    writeFileSync(join(web, 'assets', 'app.js'), 'console.log(1)')
    await montar(web)
    const inicio = await get('/')
    expect([inicio.statusCode, inicio.headers['content-type'], inicio.body]).toEqual([200, 'text/html; charset=utf-8', '<!doctype html><title>Cerebro</title>'])
    expect((await get('/proyectos/atlas')).body).toBe('<!doctype html><title>Cerebro</title>')
    expect((await get('/assets/app.js')).body).toBe('console.log(1)')
    expect((await get('/api/no-existe')).json()).toEqual({ error: 'NOT_FOUND' })
    expect((await get('/kit/no-existe.txt')).json()).toEqual({ error: 'NOT_FOUND' })
    expect((await get('/api/salud')).json()).toEqual({ ok: true })
  })
})
