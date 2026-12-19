// F5 · crearApp y rutas de cuenta: salud, errores, cookie protegida, alta por invitación y administración.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { crearApp } from '../../src/app.js'
import type { BrainApp } from '../../src/dominio/tipos.js'

const T0 = new Date('2026-12-01T09:00:00.000Z')
const embedder = { model: 'nulo', dimensions: 1024, similarityThreshold: 0.5, embed: async () => [] }
let app: BrainApp

beforeEach(async () => {
  app = await crearApp({ database: { kind: 'pglite' }, embedder, clock: () => T0, publicOrigin: 'https://c.es/', autoIndex: false })
  await app.console.createAdmin({ email: 'alba@ejemplo.es', display_name: 'Alba', password: 'alba-clave-1' })
})
afterEach(async () => {
  await app.close()
})

const pedir = async (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, cookie?: string, cuerpo?: unknown) => {
  const r = await app.http.inject({
    method,
    url,
    headers: { ...(cookie ? { cookie } : {}), ...(cuerpo !== undefined ? { 'content-type': 'application/json' } : {}) },
    payload: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  })
  const sc = r.headers['set-cookie']
  return { status: r.statusCode, json: r.body ? JSON.parse(r.body) : null, setCookie: Array.isArray(sc) ? sc.join('\n') : (sc ?? ''), headers: r.headers }
}
const cookieDe = (setCookie: string) => /cb_sesion=[^;]+/.exec(setCookie)?.[0] ?? ''

describe('app y rutas de cuenta', () => {
  it('salud responde sin sesión y nada se guarda en caché', async () => {
    const r = await pedir('GET', '/api/salud')
    expect(r.status).toBe(200)
    expect(r.json).toEqual({ ok: true })
    expect(r.headers['cache-control']).toBe('no-store')
  })

  it('sin sesión: 401; ruta que no existe: 404; cuerpo mal formado: 400', async () => {
    expect(await pedir('GET', '/api/sesion')).toMatchObject({ status: 401, json: { error: 'UNAUTHENTICATED' } })
    expect(await pedir('GET', '/api/no-existe')).toMatchObject({ status: 404, json: { error: 'NOT_FOUND' } })
    expect(await pedir('POST', '/api/sesion', undefined, { email: 3 })).toMatchObject({ status: 400, json: { error: 'INVALID' } })
  })

  it('entrar pone una cookie httpOnly, Secure y SameSite; la sesión se comprueba en la base', async () => {
    const mala = await pedir('POST', '/api/sesion', undefined, { email: 'alba@ejemplo.es', password: 'no-es-esta' })
    expect(mala).toMatchObject({ status: 401, json: { error: 'UNAUTHENTICATED' } })
    const r = await pedir('POST', '/api/sesion', undefined, { email: 'alba@ejemplo.es', password: 'alba-clave-1' })
    expect(r.status).toBe(200)
    expect(r.setCookie).toMatch(/HttpOnly/)
    expect(r.setCookie).toMatch(/Secure/)
    expect(r.setCookie).toMatch(/SameSite=Lax/)
    const cookie = cookieDe(r.setCookie)
    expect((await pedir('GET', '/api/sesion', cookie)).json).toMatchObject({ email: 'alba@ejemplo.es', role: 'admin' })
    expect((await pedir('DELETE', '/api/sesion', cookie)).status).toBe(204)
    expect((await pedir('GET', '/api/sesion', cookie)).status).toBe(401)
  })

  it('solo la administración invita; el alta entra con su cookie y no administra', async () => {
    const alba = cookieDe((await pedir('POST', '/api/sesion', undefined, { email: 'alba@ejemplo.es', password: 'alba-clave-1' })).setCookie)
    const inv = await pedir('POST', '/api/admin/invitaciones', alba, { email: 'bea@ejemplo.es' })
    expect(inv.status).toBe(201)
    const secreto = /#invitacion=(.+)$/.exec(inv.json.link)?.[1] ?? ''
    expect(inv.json.link).toBe(`https://c.es/entrar#invitacion=${secreto}`)
    const alta = await pedir('POST', '/api/registro', undefined, { token: secreto, display_name: 'Bea', password: 'bea-clave-22' })
    expect(alta).toMatchObject({ status: 201, json: { email: 'bea@ejemplo.es', role: 'member' } })
    const bea = cookieDe(alta.setCookie)
    expect(await pedir('POST', '/api/admin/invitaciones', bea, { email: 'x@ejemplo.es' })).toMatchObject({ status: 403, json: { error: 'FORBIDDEN' } })
    expect((await pedir('GET', '/api/admin/cuentas', bea)).status).toBe(403)
    expect((await pedir('GET', '/api/admin/cuentas', alba)).json.map((c: { email: string }) => c.email).sort()).toEqual(['alba@ejemplo.es', 'bea@ejemplo.es'])
    expect(await app.console.passwordLink('BEA@ejemplo.es')).toMatch(/^https:\/\/c\.es\/entrar#cambio=[A-Za-z0-9_-]{43}$/)
  })

  it('el error lleva message solo cuando hay texto en llano: inhabilitar la última cuenta de administración', async () => {
    const alba = cookieDe((await pedir('POST', '/api/sesion', undefined, { email: 'alba@ejemplo.es', password: 'alba-clave-1' })).setCookie)
    const [cuenta] = (await pedir('GET', '/api/admin/cuentas', alba)).json as { user_id: string }[]
    const r = await pedir('PUT', `/api/admin/cuentas/${cuenta?.user_id}/inhabilitada`, alba, { disabled: true })
    expect([r.status, r.json]).toEqual([400, { error: 'INVALID', message: 'No se puede inhabilitar: es la última cuenta de administración activa.' }])
    expect((await pedir('GET', '/api/no-existe')).json).toEqual({ error: 'NOT_FOUND' })
    expect((await pedir('GET', '/api/sesion')).json).toEqual({ error: 'UNAUTHENTICATED' })
  })
})
