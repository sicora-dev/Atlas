// E01 · Alta solo por invitación (PETICION 3; D2; D6g).
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { Navegador } from './apoyo/clientes.js'
import { montar, ORIGEN } from './apoyo/montar.js'
import { CONTRASENAS, entrar, esperar, secretoDe } from './apoyo/mundo.js'

const H72 = 72 * 3600 * 1000

describe('Cuentas', () => {
  it('E01 Alta solo por invitación, contraseñas con scrypt, cookie protegida y enlace de cambio de un solo uso', async () => {
    const m = await montar()
    try {
      // Alba crea la primera cuenta de administración desde la consola; una segunda vez se niega.
      await m.app.console.createAdmin({ email: 'Alba@Ejemplo.es ', display_name: 'Alba', password: CONTRASENAS.alba })
      await expect(m.app.console.createAdmin({ email: 'otra@ejemplo.es', display_name: 'Otra', password: 'otra-clave-larga-1' })).rejects.toThrow()
      const alba = await entrar(m, 'alba@ejemplo.es', CONTRASENAS.alba)

      // Nadie se registra sin invitación válida.
      const intrusa = new Navegador(m.app)
      const sin = await intrusa.post('/api/registro', { token: 'inventado', display_name: 'Intrusa', password: 'intrusa-clave-1' })
      expect(sin.status).toBe(400)
      expect(sin.body).toEqual({ error: 'INVALID_LINK' })

      // Solo la administración invita.
      const inv = esperar(await alba.post('/api/admin/invitaciones', { email: 'bea@ejemplo.es' }), 201)
      expect(inv.link.startsWith(`${ORIGEN}/`)).toBe(true)
      expect(new Date(inv.invitation.expires_at).getTime() - m.reloj.ahora().getTime()).toBe(H72)
      const token = secretoDe(inv.link)
      expect(esperar(await intrusa.post('/api/invitacion/consultar', { token }), 200).email).toBe('bea@ejemplo.es')

      // Bea entra con su enlace y ya tiene su cerebro personal.
      const bea = new Navegador(m.app)
      const alta = await bea.post('/api/registro', { token, display_name: 'Bea', password: CONTRASENAS.bea })
      expect(alta.status).toBe(201)
      expect(alta.body.email).toBe('bea@ejemplo.es')
      expect(alta.body.role).toBe('member')
      expect(alta.setCookie).toMatch(/cb_sesion=/)
      expect(alta.setCookie).toMatch(/HttpOnly/i)
      expect(alta.setCookie).toMatch(/Secure/i)
      expect(alta.setCookie).toMatch(/SameSite=(Lax|Strict)/i)
      const proyectos = esperar(await bea.get('/api/proyectos'), 200)
      expect(proyectos.filter((p: { kind: string }) => p.kind === 'personal')).toHaveLength(1)
      expect(esperar(await bea.post('/api/admin/invitaciones', { email: 'x@ejemplo.es' }), 403)).toEqual({ error: 'FORBIDDEN' })

      // El mismo enlace no sirve dos veces.
      const otraVez = await new Navegador(m.app).post('/api/registro', { token, display_name: 'Bea 2', password: 'bea-otra-clave-1' })
      expect(otraVez.body).toEqual({ error: 'INVALID_LINK' })

      // Un enlace sin usar deja de servir a las 72 horas.
      const inv2 = esperar(await alba.post('/api/admin/invitaciones', { email: 'carlos@ejemplo.es' }), 201)
      m.reloj.avanzar(H72 + 60_000)
      const tarde = await new Navegador(m.app).post('/api/registro', { token: secretoDe(inv2.link), display_name: 'Carlos', password: CONTRASENAS.carlos })
      expect(tarde.body).toEqual({ error: 'INVALID_LINK' })

      // Contraseña mala: misma respuesta que correo inexistente.
      const mala = await new Navegador(m.app).post('/api/sesion', { email: 'bea@ejemplo.es', password: 'no-es-esta-1' })
      const nadie = await new Navegador(m.app).post('/api/sesion', { email: 'nadie@ejemplo.es', password: 'no-es-esta-1' })
      expect(mala.status).toBe(401)
      expect(mala.texto).toBe(nadie.texto)

      // Las contraseñas se guardan con scrypt y nunca en claro.
      const filas = await m.app.db.query<{ password_hash: string }>('SELECT password_hash FROM users')
      expect(filas).toHaveLength(2)
      for (const f of filas) {
        expect(f.password_hash).toMatch(/^scrypt\$/)
        expect(f.password_hash).not.toContain(CONTRASENAS.bea)
        expect(f.password_hash).not.toContain(CONTRASENAS.alba)
      }
      const huellas = await m.app.db.query<{ token_hash: string }>('SELECT token_hash FROM one_time_links')
      expect(huellas.map((h) => h.token_hash)).toContain(createHash('sha256').update(token).digest('hex'))

      // Alba genera para Bea un enlace de cambio de contraseña: sirve una vez y cierra las sesiones de Bea.
      const beaId = esperar(await bea.get('/api/sesion'), 200).user_id
      const cambio = esperar(await alba.post(`/api/admin/cuentas/${beaId}/enlace-contrasena`), 201)
      const nueva = 'bea-clave-nueva-44'
      esperar(await new Navegador(m.app).post('/api/contrasena', { token: secretoDe(cambio.link), password: nueva }), 204)
      expect((await bea.get('/api/sesion')).status).toBe(401)
      const repetido = await new Navegador(m.app).post('/api/contrasena', { token: secretoDe(cambio.link), password: 'otra-clave-mas-5' })
      expect(repetido.body).toEqual({ error: 'INVALID_LINK' })
      await entrar(m, 'bea@ejemplo.es', nueva)

      // Salir cierra la sesión en el servidor: la cookie vieja ya no sirve.
      const vieja = alba.cookie
      esperar(await alba.del('/api/sesion'), 204)
      alba.cookie = vieja
      expect((await alba.get('/api/sesion')).status).toBe(401)
    } finally {
      await m.app.close()
    }
  })
})
