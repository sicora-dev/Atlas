// Colocación de los nodos del grafo. Escrita para Atlas (no copia código de rsc-brain).
// Cada proyecto es un lóbulo: sus documentos se atraen hacia un centro propio y los lóbulos
// se reparten en una elipse, como los lóbulos de un cerebro. El cerebro personal, si se ve
// junto a otros proyectos, va en el centro. Simulación de fuerzas simple y determinista:
// la misma escena da siempre el mismo dibujo. Solo recibe la escena autorizada.

export interface NodoEntrada { id: string; grupo: string; grado: number }
export interface AristaEntrada { a: string; b: string; cruce: boolean }
export interface Lobulo { grupo: string; x: number; y: number; r: number }
export interface Colocacion { pos: Map<string, { x: number; y: number }>; lobulos: Lobulo[]; ancho: number; alto: number; minX: number; minY: number }

function azar(semilla: number) {
  let a = semilla >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** `vertical`: en pantallas estrechas los lóbulos se reparten de arriba abajo. */
export function colocar(nodos: NodoEntrada[], aristas: AristaEntrada[], grupos: string[], centroGrupo?: string, vertical = false): Colocacion {
  const rnd = azar(20261218 + nodos.length * 31 + aristas.length)
  const presentes = grupos.filter((g) => nodos.some((n) => n.grupo === g))
  const cuenta = new Map(presentes.map((g) => [g, nodos.filter((n) => n.grupo === g).length]))
  const radio = (g: string) => 34 * Math.sqrt(cuenta.get(g) ?? 1) + 40

  // Centros de los lóbulos
  const centros = new Map<string, { x: number; y: number }>()
  const enCentro = !vertical && presentes.length >= 3
  const enAnillo = presentes.filter((g) => !(g === centroGrupo && enCentro))
  if (presentes.length === 1) centros.set(presentes[0]!, { x: 0, y: 0 })
  else {
    const suma = enAnillo.reduce((s, g) => s + radio(g), 0)
    const R = Math.max(170, (suma * 2.3) / (2 * Math.PI) + 60)
    enAnillo.forEach((g, i) => {
      const ang = -Math.PI / 2 + (2 * Math.PI * i) / enAnillo.length + (enAnillo.length === 2 ? Math.PI / 2 : 0)
      centros.set(g, vertical ? { x: Math.sin(ang) * R * 0.7, y: -Math.cos(ang) * R * 1.5 } : { x: Math.cos(ang) * R * 1.35, y: Math.sin(ang) * R * 0.85 })
    })
    if (centroGrupo && presentes.includes(centroGrupo) && enCentro) centros.set(centroGrupo, { x: 0, y: 0 })
  }

  const n = nodos.length
  const idx = new Map(nodos.map((d, i) => [d.id, i]))
  const x = new Float64Array(n), y = new Float64Array(n), vx = new Float64Array(n), vy = new Float64Array(n)
  const cx = new Float64Array(n), cy = new Float64Array(n), r = new Float64Array(n)
  nodos.forEach((d, i) => {
    const c = centros.get(d.grupo)!
    const a = i * 2.399963 + rnd() * 0.5
    const dist = 8 + Math.sqrt(i % 40) * 10 * rnd()
    x[i] = c.x + Math.cos(a) * dist; y[i] = c.y + Math.sin(a) * dist
    cx[i] = c.x; cy[i] = c.y
    r[i] = 6 + 1.8 * Math.sqrt(d.grado)
  })
  const ar = aristas.map((e) => [idx.get(e.a), idx.get(e.b), e.cruce] as const).filter((e): e is readonly [number, number, boolean] => e[0] !== undefined && e[1] !== undefined)

  const pasos = n > 300 ? 160 : 280
  for (let t = 0; t < pasos; t++) {
    const alfa = 1 - t / pasos
    // Repulsión (n² con corte; basta hasta 500 nodos)
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const dx = x[j]! - x[i]!, dy = y[j]! - y[i]!
        let d2 = dx * dx + dy * dy
        if (d2 > 220 * 220) continue
        if (d2 < 1) d2 = 1
        const mismo = nodos[i]!.grupo === nodos[j]!.grupo
        const f = ((mismo ? 2400 : 1600) / d2) * (0.3 + alfa)
        const d = Math.sqrt(d2)
        const fx = (dx / d) * f, fy = (dy / d) * f
        vx[i]! -= fx; vy[i]! -= fy; vx[j]! += fx; vy[j]! += fy
        const min = r[i]! + r[j]! + 14
        if (d < min) {
          const empuje = ((min - d) / d) * 0.5
          x[i]! -= dx * empuje; y[i]! -= dy * empuje; x[j]! += dx * empuje; y[j]! += dy * empuje
        }
      }
    }
    // Muelles: dentro del proyecto tiran; entre proyectos apenas (no deforman los lóbulos)
    for (const [i, j, cruce] of ar) {
      const dx = x[j]! - x[i]!, dy = y[j]! - y[i]!
      const d = Math.sqrt(dx * dx + dy * dy) || 1
      const largo = cruce ? 260 : 58
      const k = (cruce ? 0.002 : 0.05) * alfa
      const f = (d - largo) * k
      vx[i]! += (dx / d) * f; vy[i]! += (dy / d) * f; vx[j]! -= (dx / d) * f; vy[j]! -= (dy / d) * f
    }
    // Gravedad hacia el centro de su lóbulo
    for (let i = 0; i < n; i++) {
      vx[i]! += (cx[i]! - x[i]!) * 0.012 * (0.5 + alfa)
      vy[i]! += (cy[i]! - y[i]!) * 0.012 * (0.5 + alfa)
      vx[i]! *= 0.6; vy[i]! *= 0.6
      x[i]! += vx[i]!; y[i]! += vy[i]!
    }
  }

  const lobulos: Lobulo[] = presentes.map((g) => {
    const mios = nodos.map((d, i) => (d.grupo === g ? i : -1)).filter((i) => i >= 0)
    const mx = mios.reduce((s, i) => s + x[i]!, 0) / mios.length
    const my = mios.reduce((s, i) => s + y[i]!, 0) / mios.length
    // Margen interior para que el nombre del proyecto quepa dentro de su lóbulo
    const rr = Math.max(...mios.map((i) => Math.hypot(x[i]! - mx, y[i]! - my) + r[i]!)) + 44
    return { grupo: g, x: mx, y: my, r: rr }
  })

  // Los lóbulos no se pisan: si dos se solapan, se separan moviendo todos sus documentos
  const deGrupo = new Map(presentes.map((g) => [g, nodos.map((d, i) => (d.grupo === g ? i : -1)).filter((i) => i >= 0)]))
  const mover = (l: Lobulo, dx: number, dy: number) => {
    l.x += dx; l.y += dy
    for (const i of deGrupo.get(l.grupo)!) { x[i]! += dx; y[i]! += dy }
  }
  for (let vuelta = 0; vuelta < 80; vuelta++) {
    let movido = false
    for (let a = 0; a < lobulos.length; a++) {
      for (let b = a + 1; b < lobulos.length; b++) {
        const la = lobulos[a]!, lb = lobulos[b]!
        let dx = lb.x - la.x, dy = lb.y - la.y
        let d = Math.hypot(dx, dy)
        if (d < 0.01) { dx = 1; dy = 0; d = 1 }
        const min = la.r + lb.r + 28
        if (d >= min) continue
        const k = (min - d) / 2 / d
        mover(la, -dx * k, -dy * k); mover(lb, dx * k, dy * k)
        movido = true
      }
    }
    if (!movido) break
  }

  const pos = new Map<string, { x: number; y: number }>()
  nodos.forEach((d, i) => pos.set(d.id, { x: x[i]!, y: y[i]! }))
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  for (const l of lobulos) { minX = Math.min(minX, l.x - l.r); minY = Math.min(minY, l.y - l.r); maxX = Math.max(maxX, l.x + l.r); maxY = Math.max(maxY, l.y + l.r) }
  if (!lobulos.length) { minX = -100; minY = -100; maxX = 100; maxY = 100 }
  return { pos, lobulos, minX, minY, ancho: maxX - minX, alto: maxY - minY }
}

/** Sitio del nombre de cada proyecto: dentro de su lóbulo, sin pisar otro lóbulo y tapando
 *  los menos documentos posibles. `alto` es el tamaño de la letra en unidades del dibujo. */
export function colocarRotulos(
  lobulos: Lobulo[], pos: Map<string, { x: number; y: number }>, grupoDe: Map<string, string>, nombres: Map<string, string>, alto: number,
  enlaces: [string, string][] = [],
): Map<string, { x: number; y: number }> {
  const tramos = enlaces.map(([a, b]) => [pos.get(a), pos.get(b)] as const).filter((t): t is readonly [{ x: number; y: number }, { x: number; y: number }] => !!t[0] && !!t[1])
  const salida = new Map<string, { x: number; y: number }>()
  const puntos = [...pos.entries()]
  for (const l of lobulos) {
    const ancho = (nombres.get(l.grupo) ?? '').length * alto * 0.62 + alto
    let mejor = { x: l.x, y: l.y - l.r + alto * 1.6 }, coste = Infinity
    for (let i = 0; i < 16; i++) {
      const ang = -Math.PI / 2 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (Math.PI / 8)
      for (const f of [0.78, 0.62, 0.46]) {
        const cx = l.x + Math.cos(ang) * (l.r * f), cy = l.y + Math.sin(ang) * (l.r * f)
        const x0 = cx - ancho / 2, x1 = cx + ancho / 2, y0 = cy - alto, y1 = cy + alto * 0.35
        let c = Math.abs(ang + Math.PI / 2) * 4 + (0.78 - f) * 20
        // Que no salga de su lóbulo
        for (const [px, py] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]] as const) {
          const fuera = Math.hypot(px - l.x, py - l.y) - l.r
          if (fuera > 0) c += fuera * 30
        }
        // Que no pise otro lóbulo
        for (const o of lobulos) {
          if (o === l) continue
          const qx = Math.max(x0, Math.min(o.x, x1)), qy = Math.max(y0, Math.min(o.y, y1))
          const dentro = o.r - Math.hypot(qx - o.x, qy - o.y)
          if (dentro > 0) c += 1000 + dentro * 50
        }
        // Que tape pocos documentos
        for (const [id, p] of puntos) {
          if (p.x > x0 - 10 && p.x < x1 + 10 && p.y > y0 - 10 && p.y < y1 + 14) c += grupoDe.get(id) === l.grupo ? 40 : 80
          // El rótulo de un documento cuelga debajo de él: que tampoco lo pise
          else if (p.x > x0 - alto * 4 && p.x < x1 + alto * 4 && p.y > y0 - alto * 2.6 && p.y <= y0 - 10) c += grupoDe.get(id) === l.grupo ? 8 : 30
        }
        // Que no lo crucen enlaces (aproximados como rectas)
        for (const [p, q] of tramos) {
          for (let k = 0.05; k < 1; k += 0.1) {
            const sx = p.x + (q.x - p.x) * k, sy = p.y + (q.y - p.y) * k
            if (sx > x0 - 4 && sx < x1 + 4 && sy > y0 - 4 && sy < y1 + 4) { c += 25; break }
          }
        }
        if (c < coste) { coste = c; mejor = { x: cx, y: cy } }
      }
    }
    salida.set(l.grupo, mejor)
  }
  return salida
}

/** Punto de control de un arco entre dos proyectos que evita atravesar un tercer lóbulo si se puede. */
export function rutaArco(
  a: { x: number; y: number }, b: { x: number; y: number }, propios: Set<string>, lobulos: Lobulo[],
): { x: number; y: number } {
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2
  const dx = b.x - a.x, dy = b.y - a.y
  const largo = Math.hypot(dx, dy) || 1
  const nx = -dy / largo, ny = dx / largo
  // Por defecto curva hacia el centro del cerebro (como el cuerpo calloso)
  const haciaCentro = -(mx * nx + my * ny) >= 0 ? 1 : -1
  let mejor = { x: mx + nx * largo * 0.2 * haciaCentro, y: my + ny * largo * 0.2 * haciaCentro }, coste = Infinity
  for (const k of [0.2, -0.2, 0.32, -0.32, 0.45, -0.45, 0.6, -0.6, 0.12, -0.12]) {
    const kk = k * haciaCentro
    const qx = mx + nx * largo * kk, qy = my + ny * largo * kk
    let c = Math.abs(k) * 2 + (k < 0 ? 1 : 0)
    for (let t = 0.08; t < 0.93; t += 0.06) {
      const u = 1 - t
      const px = u * u * a.x + 2 * u * t * qx + t * t * b.x, py = u * u * a.y + 2 * u * t * qy + t * t * b.y
      for (const l of lobulos) {
        if (propios.has(l.grupo)) continue
        const dentro = l.r * 0.92 - Math.hypot(px - l.x, py - l.y)
        if (dentro > 0) c += 10 + dentro
      }
    }
    if (c < coste) { coste = c; mejor = { x: qx, y: qy } }
  }
  return mejor
}
