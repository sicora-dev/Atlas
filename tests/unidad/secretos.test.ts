// F3 · Secretos: scrypt con sal, comparación segura y huellas sha256 (D6g).
import { describe, expect, it } from 'vitest'
import { comprobarContrasena, cifrarContrasena, huellaSecreto, nuevoSecreto } from '../../src/cuentas/secretos.js'

describe('secretos', () => {
  it('cifra con scrypt y solo acepta la contraseña buena', async () => {
    const guardada = await cifrarContrasena('una-clave-larga-1')
    expect(guardada).toMatch(/^scrypt\$16384\$8\$5\$[A-Za-z0-9_-]{22}\$[A-Za-z0-9_-]{43}$/)
    expect(guardada).not.toContain('una-clave-larga-1')
    expect(await comprobarContrasena('una-clave-larga-1', guardada)).toBe(true)
    expect(await comprobarContrasena('una-clave-larga-2', guardada)).toBe(false)
  })

  it('la misma contraseña da dos huellas distintas (sal aleatoria)', async () => {
    const a = await cifrarContrasena('igual-igual-igual')
    const b = await cifrarContrasena('igual-igual-igual')
    expect(a).not.toBe(b)
    expect(await comprobarContrasena('igual-igual-igual', b)).toBe(true)
  })

  it('un valor guardado roto devuelve false sin lanzar', async () => {
    for (const roto of ['', 'texto', 'scrypt$1$2$3$x$y', 'bcrypt$16384$8$5$AAAA$BBBB', 'scrypt$99999999$8$5$AAAA$BBBB']) {
      expect(await comprobarContrasena('lo-que-sea-123', roto)).toBe(false)
    }
  })

  it('los secretos son aleatorios de 43 caracteres y se guardan como sha256', () => {
    const s = nuevoSecreto('cb_')
    expect(s).toMatch(/^cb_[A-Za-z0-9_-]{43}$/)
    expect(nuevoSecreto()).not.toBe(nuevoSecreto())
    expect(huellaSecreto('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  })
})
