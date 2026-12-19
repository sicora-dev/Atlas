import { describe, expect, it } from 'vitest'
import { colocar, colocarRotulos, rutaArco } from './layout'

const nodos = Array.from({ length: 30 }, (_, i) => ({ id: `d${i}`, grupo: `p${i % 3}`, grado: i % 4 }))
const aristas = nodos.slice(1).map((n, i) => ({ a: nodos[i]!.id, b: n.id, cruce: nodos[i]!.grupo !== n.grupo }))

describe('colocar', () => {
  it('da siempre el mismo dibujo para la misma escena', () => {
    const a = colocar(nodos, aristas, ['p0', 'p1', 'p2'])
    const b = colocar(nodos, aristas, ['p0', 'p1', 'p2'])
    expect([...a.pos.entries()]).toEqual([...b.pos.entries()])
  })

  it('cada documento queda más cerca del centro de su proyecto que del de los demás', () => {
    const c = colocar(nodos, aristas, ['p0', 'p1', 'p2'])
    for (const n of nodos) {
      const p = c.pos.get(n.id)!
      const dist = (g: string) => { const l = c.lobulos.find((x) => x.grupo === g)!; return Math.hypot(p.x - l.x, p.y - l.y) }
      const propio = dist(n.grupo)
      for (const g of ['p0', 'p1', 'p2']) if (g !== n.grupo) expect(propio).toBeLessThan(dist(g))
    }
  })

  it('solo usa los documentos que recibe (sin lóbulos de proyectos ausentes)', () => {
    const c = colocar(nodos.filter((n) => n.grupo === 'p0'), [], ['p0', 'p1', 'p2'])
    expect(c.lobulos.map((l) => l.grupo)).toEqual(['p0'])
  })

  it('no deja dos documentos encima', () => {
    const c = colocar(nodos, aristas, ['p0', 'p1', 'p2'])
    const ps = [...c.pos.values()]
    for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) expect(Math.hypot(ps[i]!.x - ps[j]!.x, ps[i]!.y - ps[j]!.y)).toBeGreaterThan(8)
  })

  it('los lóbulos no se pisan', () => {
    const c = colocar(nodos, aristas, ['p0', 'p1', 'p2'], 'p0')
    for (const a of c.lobulos) for (const b of c.lobulos) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(a.r + b.r)
  })

  it('el nombre de cada proyecto queda dentro de su lóbulo y fuera de los demás', () => {
    const c = colocar(nodos, aristas, ['p0', 'p1', 'p2'])
    const grupoDe = new Map(nodos.map((n) => [n.id, n.grupo]))
    const sitios = colocarRotulos(c.lobulos, c.pos, grupoDe, new Map([['p0', 'Atlas'], ['p1', 'Faro'], ['p2', 'Brújula']]), 14)
    for (const l of c.lobulos) {
      const s = sitios.get(l.grupo)!
      expect(Math.hypot(s.x - l.x, s.y - l.y)).toBeLessThan(l.r)
      for (const o of c.lobulos) if (o !== l) expect(Math.hypot(s.x - o.x, s.y - o.y)).toBeGreaterThan(o.r)
    }
  })

  it('un arco entre dos proyectos rodea un tercer lóbulo que tiene en medio', () => {
    const lobulos = [{ grupo: 'a', x: -300, y: 0, r: 60 }, { grupo: 'b', x: 300, y: 0, r: 60 }, { grupo: 'c', x: 0, y: 0, r: 100 }]
    const a = { x: -300, y: 0 }, b = { x: 300, y: 0 }
    const q = rutaArco(a, b, new Set(['a', 'b']), lobulos)
    for (let t = 0.1; t < 0.95; t += 0.05) {
      const u = 1 - t
      const py = u * u * a.y + 2 * u * t * q.y + t * t * b.y, px = u * u * a.x + 2 * u * t * q.x + t * t * b.x
      expect(Math.hypot(px, py)).toBeGreaterThan(100 * 0.92)
    }
  })
})
