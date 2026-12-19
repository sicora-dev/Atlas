// Embedder falso y determinista (D9): cada palabra se convierte en un «concepto» (sinónimos agrupados)
// y cada concepto ocupa su propia dimensión. Dos textos solo se parecen si comparten conceptos:
// coseno = conceptos en común / (raíz de |A| · raíz de |B|), sin colisiones.
import type { Embedder } from '../../../src/dominio/tipos.js'

const GRUPOS: Record<string, string[]> = {
  despido: ['despido', 'despidos', 'despedir', 'baja', 'bajas', 'cese', 'empleado', 'empleada', 'empleados', 'trabajador'],
  vuelta_atras: ['revertir', 'deshacer', 'restaurar', 'recuperar', 'vuelta', 'atras', 'rollback'],
  despliegue: ['despliegue', 'despliegues', 'desplegar', 'entrega', 'entregas', 'publicados', 'lanzamiento'],
}
const PALABRAS_VACIAS = new Set(
  'como con del las los una unos unas por para que sin sobre entre cuando donde este esta esto eso ese esa sus son hay muy mas pero tras ante bajo desde hasta segun'.split(' '),
)
const CONCEPTO = new Map<string, string>()
for (const [concepto, palabras] of Object.entries(GRUPOS)) for (const p of palabras) CONCEPTO.set(p, concepto)

export function conceptos(texto: string): string[] {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9ñ]+/)
    .filter((p) => p.length >= 3 && !PALABRAS_VACIAS.has(p))
    .map((p) => CONCEPTO.get(p) ?? p)
}

export interface EmbedderFalso extends Embedder {
  /** true = simula que Ollama no responde: embed() lanza. */
  caido: boolean
  llamadas: number
}

export function crearEmbedderFalso(): EmbedderFalso {
  const dimension = new Map<string, number>()
  const e: EmbedderFalso = {
    model: 'falso-conceptos',
    dimensions: 1024,
    similarityThreshold: 0.3,
    caido: false,
    llamadas: 0,
    async embed(textos: string[]): Promise<number[][]> {
      e.llamadas += 1
      if (e.caido) throw new Error('embedder falso caído')
      return textos.map((t) => {
        const v = new Array<number>(1024).fill(0)
        for (const c of conceptos(t)) {
          if (!dimension.has(c)) dimension.set(c, dimension.size % 1024)
          const i = dimension.get(c) as number
          v[i] = (v[i] ?? 0) + 1
        }
        const norma = Math.sqrt(v.reduce((s, x) => s + x * x, 0))
        // Texto sin conceptos: vector fijo en la última dimensión, que ningún concepto usa antes de 1023 conceptos.
        if (norma === 0) {
          v[1023] = 1
          return v
        }
        return v.map((x) => x / norma)
      })
    },
  }
  return e
}
