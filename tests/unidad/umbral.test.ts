// F15 · Medida del umbral: la elección por F1 (empate: el más alto), el corpus y la constante medida de bge-m3.
import { describe, expect, it } from 'vitest'
import { coseno, DISTINTOS, elegirUmbral, IGUALES } from '../../scripts/medir-umbral.js'
import { UMBRAL_BGE_M3 } from '../../src/dominio/significado.js'

describe('umbral de parecido', () => {
  it('elige el coseno que maximiza F1 y, si empatan, el más alto', () => {
    const pares = [
      { coseno: 0.9, igual: true },
      { coseno: 0.8, igual: true },
      { coseno: 0.7, igual: false },
      { coseno: 0.6, igual: true },
      { coseno: 0.5, igual: false },
    ]
    expect(elegirUmbral(pares)).toEqual({ umbral: 0.6, f1: 6 / 7, precision: 0.75, recall: 1 })
    // 0,9 y 0,6 dan F1 = 2/3: gana el más alto.
    const empate = [
      { coseno: 0.9, igual: true },
      { coseno: 0.8, igual: false },
      { coseno: 0.7, igual: false },
      { coseno: 0.6, igual: true },
    ]
    expect(elegirUmbral(empate).umbral).toBe(0.9)
  })

  it('el corpus tiene 30 pares iguales y 30 distintos sin repetir, y el coseno es el de siempre', () => {
    expect([IGUALES.length, DISTINTOS.length]).toEqual([30, 30])
    expect(new Set([...IGUALES, ...DISTINTOS].map(([a, b]) => `${a}|${b}`)).size).toBe(60)
    expect(coseno([1, 0], [1, 0])).toBe(1)
    expect(coseno([1, 0], [0, 1])).toBe(0)
  })

  it('el umbral de bge-m3 es el medido en docs/plan/medidas/umbral.md', () => {
    expect(UMBRAL_BGE_M3).toBe(0.64)
  })
})
