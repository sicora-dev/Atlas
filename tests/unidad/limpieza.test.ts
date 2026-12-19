// B3b · Limpieza de lo que escribe un agente (revisión B2, I3 y m1): <private> también sin cerrar, claves de varios
// formatos, contraseñas y etiquetas. limpiarDocumento respeta saltos de línea y sangrías.
// B4 (decisión 4; revisión B3, m1): el texto técnico legítimo se queda tal cual; de un secreto solo se quita el valor.
// B5 (revisión B4, I1 y m5): una ruta con puntos solo es código si empieza por un receptor habitual; y 5 secretos más.
import { describe, expect, it } from 'vitest'
import { limpiar, limpiarDocumento, limpiarEtiquetas, quitarPrivado } from '../../src/dominio/limpieza.js'

const CB = `cb_${'A'.repeat(43)}`

describe('limpieza', () => {
  it('un <private> sin cerrar quita hasta el final; con cierre, solo lo de dentro', () => {
    expect(quitarPrivado('hola <private>PRIV-SIN-CIERRE y sigue')).toBe('hola ')
    expect(quitarPrivado('a <PRIVATE>x</private> b <private>y</private> c')).toBe('a  b  c')
    expect(limpiar('hola <private>PRIV-SIN-CIERRE y sigue')).toBe('hola')
  })

  it('cambia por [oculto] las claves de cada formato y el valor de una contraseña', () => {
    const entrada = [
      CB, 'ghp_' + 'a1'.repeat(15), 'github_pat_' + 'B2_'.repeat(10), 'AKIA' + 'ABCDEFGH12345678', 'sk-ant-api03-xyz123456',
      'xoxb-1234567890-abcdef', 'password=Sup3rSecreta!', 'contraseña: otra-secreta', 'Bearer abc.def',
    ].join(' ')
    expect(limpiar(entrada)).toBe('[oculto] [oculto] [oculto] [oculto] [oculto] [oculto] password=[oculto] contraseña: [oculto] Bearer abc.def')
    expect(limpiar('cb_corta y sk-no')).toBe('cb_corta y sk-no')
  })

  it('limpiarDocumento no junta espacios ni toca las sangrías; limpiar sí junta los espacios', () => {
    const md = '# Guía\n\n    npm ci\n    npm test  # dos espacios\n<private>nota mía</private>\nclave ' + CB
    expect(limpiarDocumento(md)).toBe('# Guía\n\n    npm ci\n    npm test  # dos espacios\n\nclave [oculto]')
    expect(limpiar('a   b\t\tc')).toBe('a b c')
  })

  it('las etiquetas se limpian y se quitan las que se quedan vacías', () => {
    expect(limpiarEtiquetas(['<private>priv-tag</private>', 'ops', `clave ${CB}`])).toEqual(['ops', 'clave [oculto]'])
    expect(limpiarEtiquetas(undefined)).toBe(undefined)
  })
  it('B4: el texto técnico legítimo se queda tal cual', () => {
    const legitimos = [
      'interface Login { password: string; email: string }',
      'if (user.password == input) return true',
      'El token Bearer caduca a la hora.',
      'La contraseña se cambia cada 90 días.',
      'Usa autenticación Bearer en la cabecera.',
      'password = req.body.password;',
      'contraseña: undefined',
      'password: z.string().min(8)',
      'scikit-learn y task-runner',
      'campo password: texto libre',
    ]
    expect(legitimos.map(limpiarDocumento)).toEqual(legitimos)
  })

  it('B4: de cada secreto se quita el valor (variables, JSON, URL, cabeceras, Bearer largo, claves privadas, sk_live y sk_test)', () => {
    const AT = '@'
    const casos: [string, string][] = [
      ['PGPASSWORD=valor-de-prueba psql -h db', 'PGPASSWORD=[oculto] psql -h db'],
      ['{"password": "valor-de-prueba"}', '{"password": "[oculto]"}'],
      [`postgres://usuario:clave-de-prueba${AT}db:5432/cerebro`, `postgres://usuario:[oculto]${AT}db:5432/cerebro`],
      [`Authorization: Basic ${'dXN1YXJpbzpj'}bGF2ZQ==`, 'Authorization: Basic [oculto]'],
      [`curl -H 'Authorization: Bearer ${'eyJhbGciOiJIUzI1NiJ9'}.e30.firma'`, "curl -H 'Authorization: Bearer [oculto]'"],
      [`antes\n-----BEGIN RSA ${'PRIVATE'} KEY-----\nMIIEowIBAAKCAQEA\n-----END RSA ${'PRIVATE'} KEY-----\ndespués`, 'antes\n[oculto]\ndespués'],
      [`-----BEGIN OPENSSH ${'PRIVATE'} KEY-----\nb3BlbnNzaC1rZXk`, '[oculto]'],
      [`${'sk_'}live_${'A1'.repeat(12)} y ${'sk_'}test_${'B2'.repeat(12)}`, '[oculto] y [oculto]'],
      ['password=Sup3rSecreta!', 'password=[oculto]'],
      ['PASSWORD = "Sup3r Secreta"', 'PASSWORD = [oculto]'],
      ["contraseña: 'otra secreta'", 'contraseña: [oculto]'],
      ['const password = "abc12"', 'const password = [oculto]'],
      ['password = "Pa(ss)w0rd!"', 'password = [oculto]'],
    ]
    expect(casos.map(([entrada]) => limpiarDocumento(entrada))).toEqual(casos.map(([, salida]) => salida))
  })
  it('B5 (revisión B4, I1): una ruta con puntos solo es código si empieza por un receptor habitual', () => {
    const casos: [string, string][] = [
      ['password=Correct.Horse', 'password=[oculto]'],
      ['contraseña: Hola.Mundo2024', 'contraseña: [oculto]'],
      ['password=Admin.Pass1', 'password=[oculto]'],
      ['password: process.env.DB_PASS', 'password: process.env.DB_PASS'],
      ['password = req.body.password;', 'password = req.body.password;'],
      ['password = config.db.password', 'password = config.db.password'],
      ['password = settings.DATABASE_PASSWORD', 'password = settings.DATABASE_PASSWORD'],
      ['if (user.password == input) return true', 'if (user.password == input) return true'],
    ]
    expect(casos.map(([entrada]) => limpiarDocumento(entrada))).toEqual(casos.map(([, salida]) => salida))
  })

  it('B5 (revisión B4, m5): se quitan también POSTGRES_PASSWORD en YAML, password con tipo, la URL con @ en la contraseña y api_key', () => {
    const AT = '@'
    const casos: [string, string][] = [
      ['POSTGRES_PASSWORD: valor-de-prueba', 'POSTGRES_PASSWORD: [oculto]'],
      ['    POSTGRES_PASSWORD: "valor de prueba"', 'POSTGRES_PASSWORD: [oculto]'],
      ['password: str = "valor-de-prueba"', 'password: str = [oculto]'],
      ["const password: string = 'valor-de-prueba'", 'const password: string = [oculto]'],
      [`postgres://usuario:clave${AT}con${AT}arrobas${AT}db/cerebro`, `postgres://usuario:[oculto]${AT}db/cerebro`],
      ['api_key: valor-de-prueba', 'api_key: [oculto]'],
      ['{"api_key": "valor-de-prueba"}', '{"api_key": "[oculto]"}'],
    ]
    expect(casos.map(([entrada]) => limpiarDocumento(entrada))).toEqual(casos.map(([, salida]) => salida))
    const siguenIgual = [
      'password: Optional[str] = None',
      'api_key: string',
      'api_key = os.environ["API_KEY"]',
      'POSTGRES_PASSWORD es la variable del compose',
      'POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:-cerebro}',
      `ssh://git${AT}github.com:22/alba/atlas.git y https://x.es:8443/a${AT}b`,
      'if(user.password==inputValue)',
      'password = getPassword(user)',
    ]
    expect(siguenIgual.map(limpiarDocumento)).toEqual(siguenIgual)
  })
})
