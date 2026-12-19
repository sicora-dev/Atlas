// E20 · Se despliega en el servidor del dueño con Coolify (PETICION 1; D9, D11).
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { Navegador } from './apoyo/clientes.js'
import { montar } from './apoyo/montar.js'
import { esperar } from './apoyo/mundo.js'

const raiz = (ruta: string) => fileURLToPath(new URL(`../../${ruta}`, import.meta.url))

describe('Despliegue', () => {
  it('E20 Compose para Coolify con app, base con pgvector y servicio de significado con bge-m3, sin Caddy; la app responde a la salud', async () => {
    expect(existsSync(raiz('Dockerfile'))).toBe(true)
    expect(existsSync(raiz('compose.yaml'))).toBe(true)
    const compose = readFileSync(raiz('compose.yaml'), 'utf8')
    for (const servicio of ['app', 'db', 'ollama']) expect(compose).toMatch(new RegExp(`^  ${servicio}:\\s*$`, 'm'))
    expect(compose).toMatch(/image:\s*pgvector\/pgvector:\d+\.\d+\.\d+-pg17[\w.-]*/)
    expect(compose).toMatch(/image:\s*ollama\/ollama:\d[.\w-]*/)
    expect(compose).not.toMatch(/:latest\b/)
    expect(compose).toContain('bge-m3')
    expect(compose).not.toMatch(/caddy/i)
    expect(compose).not.toMatch(/["']?\d+:5432["']?/)
    expect(compose).not.toMatch(/["']?\d+:11434["']?/)

    const m = await montar()
    try {
      const salud = esperar(await new Navegador(m.app).get('/api/salud'), 200)
      expect(salud).toEqual({ ok: true })
    } finally {
      await m.app.close()
    }
  })
})
