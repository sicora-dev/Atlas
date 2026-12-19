// Órdenes de consola (D2): crear la primera cuenta de administración y sacar un enlace de cambio de contraseña.
// No tienen ruta HTTP. Usan la misma configuración que el servidor (DATABASE_URL o PGLITE_DIR y PUBLIC_ORIGIN).
// Con PGlite en archivo, se lanzan con el servidor parado: PGlite no admite dos procesos sobre la misma carpeta.
//   node dist/src/consola.js crear-admin --email alba@ejemplo.es --nombre "Alba"   (la contraseña, por la entrada estándar)
//   node dist/src/consola.js enlace-contrasena --email alba@ejemplo.es
import { pathToFileURL } from 'node:url'
import { crearApp } from './app.js'
import { configuracionDesdeEntorno } from './servidor.js'

export const USO = `Uso:
  node dist/src/consola.js crear-admin --email <correo> --nombre <nombre>   (pide la contraseña por la entrada estándar)
  node dist/src/consola.js enlace-contrasena --email <correo>`

function opcion(args: string[], nombre: string): string | undefined {
  const i = args.indexOf(nombre)
  const valor = i >= 0 ? args[i + 1] : undefined
  return valor && !valor.startsWith('--') ? valor : undefined
}

/** Ejecuta una orden. Devuelve el código de salida: 0 bien, 1 error, 2 orden mal escrita. */
export async function ejecutarConsola(
  args: string[],
  env: NodeJS.ProcessEnv,
  leerContrasena: () => Promise<string>,
  escribir: (texto: string) => void,
): Promise<number> {
  const [orden, ...resto] = args
  const email = opcion(resto, '--email')
  const nombre = opcion(resto, '--nombre')
  if (!email || (orden === 'crear-admin' && !nombre) || (orden !== 'crear-admin' && orden !== 'enlace-contrasena')) {
    escribir(USO)
    return 2
  }
  let app
  try {
    app = await crearApp({ ...configuracionDesdeEntorno(env, process.cwd()).opciones, autoIndex: false })
  } catch (e) {
    escribir(`Error: ${(e as Error).message}`)
    return 1
  }
  try {
    if (orden === 'crear-admin') {
      const u = await app.console.createAdmin({ email, display_name: nombre ?? '', password: await leerContrasena() })
      escribir(`Cuenta de administración creada: ${u.email}`)
    } else {
      escribir(`Enlace de un solo uso (caduca en 72 horas): ${await app.console.passwordLink(email)}`)
    }
    return 0
  } catch (e) {
    const codigo = (e as { code?: string }).code
    escribir(`Error: ${codigo === 'INVALID' ? 'correo, nombre o contraseña no válidos (la contraseña, de 8 a 200 caracteres)' : (e as Error).message}`)
    return 1
  } finally {
    await app.close()
  }
}

/** Contraseña desde la entrada estándar: en una terminal no se ve al escribir; por tubería, la primera línea. */
async function leerContrasenaDeEntrada(): Promise<string> {
  const entrada = process.stdin
  if (!entrada.isTTY) {
    let texto = ''
    for await (const trozo of entrada) texto += String(trozo)
    return texto.split(/\r?\n/)[0] ?? ''
  }
  process.stdout.write('Contraseña (no se ve al escribir): ')
  entrada.setRawMode(true)
  entrada.resume()
  return new Promise((resolver) => {
    let texto = ''
    const leer = (trozo: Buffer) => {
      for (const c of trozo.toString('utf8')) {
        if (c === '\r' || c === '\n') {
          entrada.setRawMode(false)
          entrada.pause()
          entrada.off('data', leer)
          process.stdout.write('\n')
          resolver(texto)
          return
        }
        if (c === '\u0003') process.exit(130)
        texto = c === '\u007f' ? texto.slice(0, -1) : texto + c
      }
    }
    entrada.on('data', leer)
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await ejecutarConsola(process.argv.slice(2), process.env, leerContrasenaDeEntrada, (t) => console.log(t))
}
