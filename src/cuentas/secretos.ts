// Secretos de cuentas (D6g): contraseñas con scrypt y secretos aleatorios que se guardan solo como huella.
// Parámetros de scrypt: N = 2^14, r = 8, p = 5, una de las combinaciones mínimas que da la OWASP Password
// Storage Cheat Sheet (equivale en coste a N = 2^17, r = 8, p = 1 y usa 16 MiB por cálculo).
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'

const N = 16384
const R = 8
const P = 5
const LARGO = 32
const MEMORIA_MAXIMA = 64 * 1024 * 1024

function derivar(contrasena: string, sal: Buffer, n: number, r: number, p: number): Promise<Buffer> {
  return new Promise((resolver, rechazar) => {
    scrypt(contrasena.normalize('NFC'), sal, LARGO, { N: n, r, p, maxmem: MEMORIA_MAXIMA }, (error, clave) => {
      if (error) rechazar(error)
      else resolver(clave)
    })
  })
}

/** Devuelve `scrypt$N$r$p$sal$hash` (sal y hash en base64url). */
export async function cifrarContrasena(contrasena: string): Promise<string> {
  const sal = randomBytes(16)
  const hash = await derivar(contrasena, sal, N, R, P)
  return `scrypt$${N}$${R}$${P}$${sal.toString('base64url')}$${hash.toString('base64url')}`
}

/** Compara en tiempo constante. Un formato que no se entiende devuelve false, nunca lanza. */
export async function comprobarContrasena(contrasena: string, guardada: string): Promise<boolean> {
  const partes = guardada.split('$')
  if (partes.length !== 6 || partes[0] !== 'scrypt') return false
  const [n, r, p] = [Number(partes[1]), Number(partes[2]), Number(partes[3])]
  if (![n, r, p].every((x) => Number.isInteger(x) && x > 0) || n > 1 << 20) return false
  const esperado = Buffer.from(partes[5] as string, 'base64url')
  if (esperado.length !== LARGO) return false
  try {
    const hash = await derivar(contrasena, Buffer.from(partes[4] as string, 'base64url'), n, r, p)
    return timingSafeEqual(hash, esperado)
  } catch {
    return false
  }
}

/** Secreto de 32 bytes aleatorios en base64url (43 caracteres), con prefijo opcional (las claves MCP llevan `cb_`). */
export function nuevoSecreto(prefijo = ''): string {
  return `${prefijo}${randomBytes(32).toString('base64url')}`
}

/** Huella sha256 en hexadecimal: lo único que se guarda de sesiones, enlaces de un uso y claves MCP. */
export function huellaSecreto(secreto: string): string {
  return createHash('sha256').update(secreto).digest('hex')
}
