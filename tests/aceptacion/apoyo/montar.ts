// Montaje de la app para las pruebas de aceptación: PGlite en memoria, embedder falso y reloj inyectable.
// crearApp se importa con una ruta en variable: así `tsc` no falla mientras src/app.ts no existe,
// y cada prueba falla con «FALTA src/app.ts» hasta que lo escriba una ficha.
import type { BrainApp, Clock, CrearApp } from '../../../src/dominio/tipos.js'
import { crearEmbedderFalso, type EmbedderFalso } from './embedder-falso.js'

export const ORIGEN = 'https://cerebro.prueba'

export interface RelojFalso {
  ahora: Clock
  avanzar(ms: number): void
}

/** Reloj que solo avanza cuando la prueba lo pide. Empieza el 1-12-2026 a las 09:00 UTC. */
export function crearReloj(inicio = new Date('2026-12-01T09:00:00.000Z')): RelojFalso {
  let t = inicio.getTime()
  return {
    ahora: () => new Date(t),
    avanzar: (ms: number) => {
      t += ms
    },
  }
}

const RUTA_APP = '../../../src/app.js'

export async function cargarCrearApp(): Promise<CrearApp> {
  let modulo: { crearApp?: CrearApp }
  try {
    modulo = (await import(RUTA_APP)) as { crearApp?: CrearApp }
  } catch (e) {
    throw new Error(`FALTA src/app.ts con export crearApp (${(e as Error).message.split('\n')[0]})`)
  }
  if (typeof modulo.crearApp !== 'function') throw new Error('FALTA export crearApp en src/app.ts')
  return modulo.crearApp
}

export interface Montaje {
  app: BrainApp
  reloj: RelojFalso
  embedder: EmbedderFalso
}

export async function montar(): Promise<Montaje> {
  const crearApp = await cargarCrearApp()
  const reloj = crearReloj()
  const embedder = crearEmbedderFalso()
  const app = await crearApp({
    database: { kind: 'pglite' },
    embedder,
    clock: reloj.ahora,
    publicOrigin: ORIGEN,
    autoIndex: false,
  })
  return { app, reloj, embedder }
}
