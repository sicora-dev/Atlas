// F24 · Arranque y consola: configuración desde el entorno, salud por HTTP de verdad y las dos órdenes de consola.
import { spawn } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { ejecutarConsola, USO } from '../../src/consola.js'
import { crearClave } from '../../src/cuentas/claves.js'
import { iniciarSesion } from '../../src/dominio/sesiones.js'
import { arrancar, configuracionDesdeEntorno, REINDEXAR_CADA_MS } from '../../src/servidor.js'

const carpeta = () => mkdtempSync(join(tmpdir(), 'cb-datos-'))
const SIN_OLLAMA = 'http://127.0.0.1:9'

describe('arranque y consola', () => {
  it('pide PUBLIC_ORIGIN y una base en disco; con DATABASE_URL usa pg y con PGLITE_DIR, PGlite', () => {
    expect(() => configuracionDesdeEntorno({ PGLITE_DIR: '/datos' }, '/app')).toThrow('Falta PUBLIC_ORIGIN')
    expect(() => configuracionDesdeEntorno({ PUBLIC_ORIGIN: 'https://c.es' }, '/app')).toThrow('Falta DATABASE_URL (PostgreSQL) o PGLITE_DIR')
    expect(() => configuracionDesdeEntorno({ PUBLIC_ORIGIN: 'https://c.es', PGLITE_DIR: '/datos', PORT: 'tres' }, '/app')).toThrow('PORT no es un puerto válido')
    const pg = configuracionDesdeEntorno({ PUBLIC_ORIGIN: 'https://c.es/', DATABASE_URL: 'postgres://u:p@db:5432/c', OLLAMA_URL: 'http://ollama:11434' }, '/app')
    expect([pg.opciones.database, pg.opciones.publicOrigin, pg.opciones.webDir, pg.opciones.kitDir, pg.puerto, pg.host]).toEqual([
      { kind: 'pg', url: 'postgres://u:p@db:5432/c' },
      'https://c.es',
      '/app/dist/web',
      '/app/kit',
      3000,
      '0.0.0.0',
    ])
    expect([pg.opciones.embedder.model, pg.opciones.embedder.similarityThreshold]).toEqual(['bge-m3:567m', 0.64])
    expect(configuracionDesdeEntorno({ PUBLIC_ORIGIN: 'http://127.0.0.1:3412', PGLITE_DIR: '/datos', PORT: '3412' }, '/r').opciones.database).toEqual({ kind: 'pglite', dataDir: '/datos' })
  })

  it('arranca con PGlite en una carpeta, responde a la salud por HTTP y para', async () => {
    const s = await arrancar(configuracionDesdeEntorno({ PUBLIC_ORIGIN: 'http://127.0.0.1', PGLITE_DIR: carpeta(), PORT: '0', HOST: '127.0.0.1', OLLAMA_URL: SIN_OLLAMA }, process.cwd()))
    try {
      const r = await fetch(`${s.direccion}/api/salud`)
      expect([r.status, await r.json()]).toEqual([200, { ok: true }])
    } finally {
      await s.parar()
    }
  })

  it('B6: al arrancar escribe «Atlas escucha en …» y, sin PUBLIC_ORIGIN, pone de ejemplo una dirección de Atlas', async () => {
    expect(() => configuracionDesdeEntorno({ PGLITE_DIR: '/datos' }, '/app')).toThrow('Falta PUBLIC_ORIGIN: la dirección pública de la app, por ejemplo https://atlas.ejemplo.es')
    const env = { ...process.env, PUBLIC_ORIGIN: 'http://127.0.0.1', PGLITE_DIR: carpeta(), PORT: '0', HOST: '127.0.0.1', OLLAMA_URL: SIN_OLLAMA }
    const hijo = spawn(process.execPath, ['--import', 'tsx', 'src/servidor.ts'], { env, stdio: ['ignore', 'pipe', 'pipe'] })
    try {
      const linea = await new Promise<string>((ok, mal) => {
        let texto = ''
        hijo.stdout.on('data', (trozo) => {
          texto += String(trozo)
          if (texto.includes('\n')) ok(texto.split('\n')[0] ?? '')
        })
        hijo.on('exit', () => mal(new Error(`salió sin escuchar: ${texto}`)))
      })
      expect(linea).toMatch(/^Atlas escucha en http:\/\/127\.0\.0\.1:\d+$/)
    } finally {
      hijo.kill('SIGTERM')
    }
  })

  it('la consola crea la primera administración una sola vez y da un enlace de contraseña; mal escrita, enseña el uso', async () => {
    const env = { PUBLIC_ORIGIN: 'https://cerebro.prueba', PGLITE_DIR: carpeta(), OLLAMA_URL: SIN_OLLAMA }
    const salida: string[] = []
    const escribir = (t: string) => {
      salida.push(t)
    }
    expect(await ejecutarConsola(['crear-admin', '--email', 'Alba@Ejemplo.es', '--nombre', 'Alba'], env, async () => 'corta', escribir)).toBe(1)
    expect(await ejecutarConsola(['crear-admin', '--email', 'Alba@Ejemplo.es', '--nombre', 'Alba'], env, async () => 'alba-clave-1', escribir)).toBe(0)
    expect(await ejecutarConsola(['crear-admin', '--email', 'otra@ejemplo.es', '--nombre', 'Otra'], env, async () => 'otra-clave-1', escribir)).toBe(1)
    expect(await ejecutarConsola(['enlace-contrasena', '--email', 'alba@ejemplo.es'], env, async () => '', escribir)).toBe(0)
    expect(await ejecutarConsola(['borrar-todo', '--email', 'alba@ejemplo.es'], env, async () => '', escribir)).toBe(2)
    expect(salida.slice(0, 3)).toEqual([
      'Error: correo, nombre o contraseña no válidos (la contraseña, de 8 a 200 caracteres)',
      'Cuenta de administración creada: alba@ejemplo.es',
      'Error: Ya hay una cuenta de administración',
    ])
    expect(salida[3]).toMatch(/^Enlace de un solo uso \(caduca en 72 horas\): https:\/\/cerebro\.prueba\/entrar#cambio=[A-Za-z0-9_-]{43}$/)
    expect(salida[4]).toBe(USO)
  })
  it('B4: cada minuto, además de indexar, cierra las sesiones sin actividad desde hace 4 horas (reloj inyectable)', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    let ahora = new Date('2026-12-01T09:00:00.000Z')
    const c = configuracionDesdeEntorno({ PUBLIC_ORIGIN: 'http://127.0.0.1', PGLITE_DIR: carpeta(), PORT: '0', HOST: '127.0.0.1', OLLAMA_URL: SIN_OLLAMA }, process.cwd())
    const s = await arrancar({ ...c, opciones: { ...c.opciones, clock: () => ahora } })
    try {
      const db = s.app.db
      await db.query("INSERT INTO users (id, email, display_name, password_hash, role, created_at) VALUES ('alba', 'alba@e.es', 'Alba', 'x', 'member', $1)", [ahora])
      await db.query("INSERT INTO projects (id, name, kind, owner_id, created_at) VALUES ('palba', 'Personal', 'personal', 'alba', $1)", [ahora])
      const web = { user_id: 'alba', role: 'member' as const, scope: null, key_permission: null, key_id: null }
      const { key } = await crearClave(db, web, ahora, { name: 'prueba', project_ids: ['palba'], permission: 'write' })
      const agente = { ...web, scope: ['palba'], key_permission: 'write' as const, key_id: key.key_id }
      const { session_id } = await iniciarSesion(db, agente, ahora, { client: 'hermes' })
      const fin = async () => (await db.query<{ end_reason: string | null }>('SELECT end_reason FROM agent_sessions WHERE id = $1', [session_id]))[0]?.end_reason
      ahora = new Date(ahora.getTime() + 4 * 3_600_000 - 60_000)
      vi.advanceTimersByTime(REINDEXAR_CADA_MS)
      await new Promise((ok) => setTimeout(ok, 300))
      expect(await fin()).toBe(null)
      ahora = new Date(ahora.getTime() + 60_000)
      vi.advanceTimersByTime(REINDEXAR_CADA_MS)
      let reason = await fin()
      for (let i = 0; i < 50 && reason !== 'inactividad'; i++) {
        await new Promise((ok) => setTimeout(ok, 100))
        reason = await fin()
      }
      expect(reason).toBe('inactividad')
    } finally {
      await s.parar()
      vi.useRealTimers()
    }
  })
})
