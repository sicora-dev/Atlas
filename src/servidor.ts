// Arranque del servidor (D11): lee la configuración del entorno, abre la base, aplica las migraciones, escucha y, cada
// minuto, reintenta el indexado por significado que quedó pendiente (D9: Ollama puede tardar en tener bge-m3) y cierra las
// sesiones de agente sin actividad desde hace 4 horas (B4).
// Se arranca desde la raíz del proyecto (en la imagen, /app): ahí busca `dist/web` y `kit`.
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { crearApp } from './app.js'
import { cerrarSesionesInactivas } from './dominio/sesiones.js'
import { crearEmbedderOllama, UMBRAL_BGE_M3 } from './dominio/significado.js'
import type { AppOptions, BrainApp } from './dominio/tipos.js'

export const REINDEXAR_CADA_MS = 60_000

export interface Configuracion {
  opciones: AppOptions
  puerto: number
  host: string
}

/** Configuración desde las variables de entorno. Lanza con un texto en llano si falta algo imprescindible. */
export function configuracionDesdeEntorno(env: NodeJS.ProcessEnv, raiz: string): Configuracion {
  const origen = (env.PUBLIC_ORIGIN ?? '').replace(/\/+$/, '')
  if (!/^https?:\/\/[^/\s]+$/.test(origen)) throw new Error('Falta PUBLIC_ORIGIN: la dirección pública de la app, por ejemplo https://atlas.ejemplo.es')
  // Sin base en disco se perdería todo al reiniciar: se exige una de las dos.
  let database: AppOptions['database']
  if (env.DATABASE_URL) database = { kind: 'pg', url: env.DATABASE_URL }
  else if (env.PGLITE_DIR) database = { kind: 'pglite', dataDir: env.PGLITE_DIR }
  else throw new Error('Falta DATABASE_URL (PostgreSQL) o PGLITE_DIR (carpeta de datos de PGlite)')
  const puerto = Number(env.PORT ?? '3000')
  if (!Number.isInteger(puerto) || puerto < 0 || puerto > 65535) throw new Error('PORT no es un puerto válido')
  return {
    opciones: {
      database,
      embedder: crearEmbedderOllama(env.OLLAMA_URL ?? 'http://127.0.0.1:11434', UMBRAL_BGE_M3),
      publicOrigin: origen,
      webDir: join(raiz, 'dist', 'web'),
      kitDir: join(raiz, 'kit'),
    },
    puerto,
    host: env.HOST ?? '0.0.0.0',
  }
}

/** Abre la app y escucha. Devuelve la app, la dirección real y cómo pararla (deja de reindexar y cierra la base). */
export async function arrancar(c: Configuracion): Promise<{ app: BrainApp; direccion: string; parar: () => Promise<void> }> {
  const app = await crearApp(c.opciones)
  const direccion = await app.http.listen({ port: c.puerto, host: c.host })
  const ahora = c.opciones.clock ?? (() => new Date())
  const cadaMinuto = () => {
    void app.indexPending().catch(() => 0)
    void cerrarSesionesInactivas(app.db, ahora()).catch(() => 0)
  }
  cadaMinuto()
  const reloj = setInterval(cadaMinuto, REINDEXAR_CADA_MS)
  return {
    app,
    direccion,
    parar: async () => {
      clearInterval(reloj)
      await app.close()
    },
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const s = await arrancar(configuracionDesdeEntorno(process.env, process.cwd()))
    console.log(`Atlas escucha en ${s.direccion}`)
    for (const senal of ['SIGTERM', 'SIGINT'] as const) {
      process.once(senal, () => {
        void s.parar().finally(() => process.exit(0))
      })
    }
  } catch (e) {
    console.error(`No arranca: ${(e as Error).message}`)
    process.exit(1)
  }
}
