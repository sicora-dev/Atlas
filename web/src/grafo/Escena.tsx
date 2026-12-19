// Dibujo del grafo en SVG: lóbulos por proyecto, enlaces con trazo según su tipo y
// enlaces entre proyectos como arcos que pasan por el centro (como el cuerpo calloso),
// con una marca en su punto medio. Impulsos que recorren los enlaces: el cerebro «vive».
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import type { GraphEdge, GraphNode, LinkType } from '../api'
import { colorProyecto, hexagono, TRAZO } from '../ui/base'
import { colocarRotulos, rutaArco, type Colocacion } from './layout'

interface Props {
  nodos: GraphNode[]
  aristas: GraphEdge[]
  col: Colocacion
  nombres: Map<string, string>
  foco: string | null
  apagados: Set<string>
  onElegir: (id: string | null) => void
}

type Vista = { x: number; y: number; w: number; h: number }
/** Hueco que dejan libre la barra de arriba del lienzo y los botones de zoom (px). */
const MARGEN = { sup: 72, inf: 64, izq: 32, der: 32 }
const MARGEN_MOVIL = { sup: 60, inf: 56, izq: 12, der: 12 }

const radio = (n: GraphNode) => 6 + 1.8 * Math.sqrt(n.degree)

function forma(n: GraphNode, x: number, y: number, r: number, color: string) {
  switch (n.type) {
    case 'episodio': return <><circle cx={x} cy={y} r={r - 1} fill="var(--lienzo)" stroke={color} stroke-width="2" /><circle cx={x} cy={y} r={r * 0.38} fill={color} /></>
    case 'nota': return <circle cx={x} cy={y} r={r - 1} fill="var(--lienzo)" stroke={color} stroke-width="2" stroke-dasharray="3 2.4" />
    case 'hecho': return <circle cx={x} cy={y} r={r} fill={color} />
    case 'decision': return <path d={`M${x} ${y - r * 1.2}L${x + r * 1.2} ${y}L${x} ${y + r * 1.2}L${x - r * 1.2} ${y}Z`} fill={color} />
    case 'guia': return <path d={`M${x - r * 0.8} ${y - r}L${x + r * 1.1} ${y}L${x - r * 0.8} ${y + r}Z`} fill={color} stroke={color} stroke-width="2" stroke-linejoin="round" />
    case 'concepto': return <path d={hexagono(x, y, r * 1.1)} fill="var(--lienzo)" stroke={color} stroke-width="2.6" />
  }
}

export function Escena({ nodos, aristas, col, nombres, foco, apagados, onElegir }: Props) {
  const svg = useRef<SVGSVGElement>(null)
  const [hover, setHover] = useState<string | null>(null)
  // Tamaño real del lienzo en píxeles: el encaje y los rótulos dependen de él
  const [caja, setCaja] = useState({ w: 0, h: 0 })
  useEffect(() => {
    if (!svg.current) return
    const ro = new ResizeObserver(([e]) => e && setCaja({ w: e.contentRect.width, h: e.contentRect.height }))
    ro.observe(svg.current)
    return () => ro.disconnect()
  }, [])

  // Encaje: el dibujo cabe en el hueco que dejan la barra de arriba y los botones de abajo
  const encajar = useCallback((): Vista | null => {
    if (!caja.w || !caja.h) return null
    const m = caja.w < 600 ? MARGEN_MOVIL : MARGEN
    const libreW = Math.max(caja.w - m.izq - m.der, 50), libreH = Math.max(caja.h - m.sup - m.inf, 50)
    const s = Math.min(libreW / col.ancho, libreH / col.alto)
    const w = caja.w / s, h = caja.h / s
    return { x: col.minX - m.izq / s - (libreW / s - col.ancho) / 2, y: col.minY - m.sup / s - (libreH / s - col.alto) / 2, w, h }
  }, [caja, col])
  const [vista, setVista] = useState<Vista>({ x: col.minX, y: col.minY, w: col.ancho, h: col.alto })
  useEffect(() => { const v = encajar(); if (v) setVista(v) }, [encajar])

  const porId = useMemo(() => new Map(nodos.map((n) => [n.document_id, n])), [nodos])
  const vecinos = useMemo(() => {
    const m = new Map<string, Set<string>>()
    for (const e of aristas) {
      if (!m.has(e.from_document_id)) m.set(e.from_document_id, new Set())
      if (!m.has(e.to_document_id)) m.set(e.to_document_id, new Set())
      m.get(e.from_document_id)!.add(e.to_document_id); m.get(e.to_document_id)!.add(e.from_document_id)
    }
    return m
  }, [aristas])
  const activo = hover ?? foco
  const cerca = activo ? new Set([activo, ...(vecinos.get(activo) ?? [])]) : null

  // Geometría de cada arista. Las de entre proyectos son arcos que esquivan un tercer lóbulo.
  const geo = useMemo(() => aristas.map((e) => {
    const a = col.pos.get(e.from_document_id), b = col.pos.get(e.to_document_id)
    const na = porId.get(e.from_document_id), nb = porId.get(e.to_document_id)
    if (!a || !b || !na || !nb) return null
    const dx = b.x - a.x, dy = b.y - a.y
    const d = Math.hypot(dx, dy) || 1
    const rb = radio(nb) + 4
    if (!e.cross_project) {
      const fx = b.x - (dx / d) * rb, fy = b.y - (dy / d) * rb
      return { e, d: `M${a.x} ${a.y}L${fx} ${fy}`, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 }
    }
    const q = rutaArco(a, b, new Set([na.project_id, nb.project_id]), col.lobulos)
    const tx = b.x - q.x, ty = b.y - q.y, td = Math.hypot(tx, ty) || 1
    const fx = b.x - (tx / td) * rb, fy = b.y - (ty / td) * rb
    return { e, d: `M${a.x} ${a.y}Q${q.x} ${q.y} ${fx} ${fy}`, mx: 0.25 * a.x + 0.5 * q.x + 0.25 * b.x, my: 0.25 * a.y + 0.5 * q.y + 0.25 * b.y }
  }).filter((g): g is NonNullable<typeof g> => g !== null), [aristas, col, porId])

  // Impulsos: un punto de luz recorre un enlace cada poco. Sin movimiento si la persona lo pide.
  const capaImpulsos = useRef<SVGGElement>(null)
  useEffect(() => {
    if (!capaImpulsos.current || !geo.length) return
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const capa = capaImpulsos.current
    const caminos = Array.from(capa.parentElement!.querySelectorAll<SVGPathElement>('path[data-arista]'))
    let vivo = true
    const activos: { p: SVGPathElement; c: SVGCircleElement; t0: number; dur: number; largo: number }[] = []
    let ultimo = 0
    const paso = (t: number) => {
      if (!vivo) return
      if (t - ultimo > 650 && caminos.length && activos.length < 4) {
        ultimo = t
        const p = caminos[Math.floor(Math.random() * caminos.length)]!
        const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle')
        c.setAttribute('r', '2.6'); c.setAttribute('class', 'impulso')
        capa.appendChild(c)
        activos.push({ p, c, t0: t, dur: 1100 + Math.random() * 600, largo: p.getTotalLength() })
      }
      for (let i = activos.length - 1; i >= 0; i--) {
        const s = activos[i]!
        const k = (t - s.t0) / s.dur
        if (k >= 1) { s.c.remove(); activos.splice(i, 1); continue }
        const pt = s.p.getPointAtLength(s.largo * (1 - Math.pow(1 - k, 2)))
        s.c.setAttribute('cx', String(pt.x)); s.c.setAttribute('cy', String(pt.y))
        s.c.setAttribute('opacity', String(Math.sin(Math.PI * k)))
      }
      requestAnimationFrame(paso)
    }
    requestAnimationFrame(paso)
    return () => { vivo = false; activos.forEach((s) => s.c.remove()) }
  }, [geo])

  // Al elegir un documento, si su ficha lo tapa (hoja inferior en el móvil, panel lateral), se desplaza el dibujo
  // useLayoutEffect: la ficha ya está en la página al terminar este pintado; no depende de temporizadores
  useLayoutEffect(() => {
    if (!foco || !svg.current) return
    {
      const p = col.pos.get(foco)
      const panel = document.querySelector('.panel-foco')
      if (!p || !svg.current) return
      const r = svg.current.getBoundingClientRect()
      const m = r.width < 600 ? MARGEN_MOVIL : MARGEN
      let libre = { x0: r.left + m.izq, y0: r.top + m.sup, x1: r.right - m.der, y1: r.bottom - m.inf }
      if (panel) {
        const pr = panel.getBoundingClientRect()
        if (pr.top > r.top + r.height * 0.3) libre = { ...libre, y1: Math.min(libre.y1, pr.top - 16) } // hoja inferior
        else if (pr.left > r.left + r.width * 0.4) libre = { ...libre, x1: Math.min(libre.x1, pr.left - 16) } // panel lateral
      }
      setVista((v) => {
        const k = r.width / v.w
        const sx = r.left + (p.x - v.x) * k, sy = r.top + (p.y - v.y) * k
        const fueraX = sx < libre.x0 + 30 || sx > libre.x1 - 30
        const fueraY = sy < libre.y0 + 30 || sy > libre.y1 - 30
        if (!fueraX && !fueraY) return v
        // Solo se mueve en el eje necesario, hasta el centro del hueco libre
        const cx = (libre.x0 + libre.x1) / 2, cy = (libre.y0 + libre.y1) / 2
        return { ...v, x: fueraX ? v.x + (sx - cx) / k : v.x, y: fueraY ? v.y + (sy - cy) / k : v.y }
      })
    }
  }, [foco, col])

  // Zoom con rueda y botones; arrastrar para mover
  const arrastre = useRef<{ x: number; y: number; vx: number; vy: number; movido: boolean } | null>(null)
  const zoom = (f: number, px = 0.5, py = 0.5) => setVista((v) => {
    const w = Math.min(Math.max(v.w * f, 120), Math.max(col.ancho, col.alto) * 4), h = (w / v.w) * v.h
    return { x: v.x + (v.w - w) * px, y: v.y + (v.h - h) * py, w, h }
  })
  const escala = caja.w ? Math.max(vista.w / caja.w, vista.h / caja.h) : 1
  const escalaTexto = Math.min(Math.max(escala, 0.35), 4)
  const muchos = nodos.length > 80
  const estrecho = caja.w > 0 && caja.w < 600
  const conEtiqueta = (n: GraphNode) => cerca?.has(n.document_id) || (!muchos && !estrecho && n.degree >= 4) || n.pinned || escala < 0.55

  const grupoDe = useMemo(() => new Map(nodos.map((n) => [n.document_id, n.project_id])), [nodos])
  const altoLobulo = 14 * escalaTexto
  const sitioRotulos = useMemo(() => colocarRotulos(col.lobulos, col.pos, grupoDe, nombres, altoLobulo, aristas.map((e) => [e.from_document_id, e.to_document_id])),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [col, grupoDe, nombres, aristas, Math.round(altoLobulo)])

  // Rótulos de documentos: debajo, encima o al lado del nodo, sin pisarse entre ellos ni con el
  // nombre de un lóbulo y sin salirse de lo que se ve. Primero el elegido, luego fijados y los más conectados.
  const rotulos = (() => {
    const t = 12 * escalaTexto
    const borde = 8 * escalaTexto
    const ocupado: { x0: number; y0: number; x1: number; y1: number }[] = []
    for (const l of col.lobulos) {
      const s = sitioRotulos.get(l.grupo)
      const w = (nombres.get(l.grupo) ?? '').length * altoLobulo * 0.6
      if (s) ocupado.push({ x0: s.x - w / 2, y0: s.y - altoLobulo, x1: s.x + w / 2, y1: s.y + altoLobulo * 0.3 })
    }
    const pisa = (b: typeof ocupado[number]) => ocupado.some((o) => b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0)
    const prioridad = (n: GraphNode) => (n.document_id === foco ? 1000 : 0) + (n.document_id === hover ? 900 : 0) + (n.pinned ? 100 : 0) + n.degree
    const salida: { n: GraphNode; x: number; y: number; anchor: 'middle' | 'start' | 'end'; texto: string; t: number }[] = []
    for (const n of nodos.filter(conEtiqueta).sort((a, b) => prioridad(b) - prioridad(a))) {
      const p = col.pos.get(n.document_id)
      if (!p) continue
      const r = radio(n)
      const texto = n.title.length > 34 ? n.title.slice(0, 32) + '…' : n.title
      const ancho = texto.length * t * 0.56
      const opciones = [
        { cx: p.x, base: p.y + r + 4 + t }, // debajo
        { cx: p.x, base: p.y - r - 6 }, // encima
        { cx: p.x + r + 6 + ancho / 2, base: p.y + t * 0.35 }, // a la derecha
        { cx: p.x - r - 6 - ancho / 2, base: p.y + t * 0.35 }, // a la izquierda
      ]
      // Que no se salga de lo que se ve
      const cajas = opciones.map((o) => {
        const cx = Math.min(Math.max(o.cx, vista.x + borde + ancho / 2), vista.x + vista.w - borde - ancho / 2)
        return { cx, base: o.base, caja: { x0: cx - ancho / 2, y0: o.base - t, x1: cx + ancho / 2, y1: o.base + t * 0.3 } }
      })
      // El primer sitio libre; el elegido siempre lleva rótulo (aunque pise). Un vecino sin sitio
      // se queda sin rótulo: su nombre está en la ficha.
      const elegido = cajas.find((c) => !pisa(c.caja)) ?? (n.document_id === foco ? cajas[0] : undefined)
      if (elegido) {
        ocupado.push(elegido.caja)
        salida.push({ n, x: elegido.cx, y: elegido.base, anchor: 'middle', texto, t })
      }
    }
    return salida
  })()

  return (
    <div class="escena">
      <svg
        ref={svg}
        viewBox={`${vista.x} ${vista.y} ${vista.w} ${vista.h}`}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label={`Grafo con ${nodos.length} documentos y ${aristas.length} enlaces. Hay una lista equivalente en «Lista».`}
        onWheel={(e) => {
          e.preventDefault()
          const r = svg.current!.getBoundingClientRect()
          zoom(e.deltaY > 0 ? 1.12 : 1 / 1.12, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height)
        }}
        onPointerDown={(e) => { arrastre.current = { x: e.clientX, y: e.clientY, vx: vista.x, vy: vista.y, movido: false } }}
        onPointerMove={(e) => {
          const a = arrastre.current
          if (!a || !svg.current) return
          const k = vista.w / svg.current.clientWidth
          if (Math.abs(e.clientX - a.x) + Math.abs(e.clientY - a.y) > 4) a.movido = true
          if (a.movido) setVista((v) => ({ ...v, x: a.vx - (e.clientX - a.x) * k, y: a.vy - (e.clientY - a.y) * k }))
        }}
        onPointerUp={(e) => {
          const a = arrastre.current
          arrastre.current = null
          if (a && !a.movido && (e.target as Element).tagName === 'svg') onElegir(null)
        }}
      >
        <defs>
          <filter id="difuso" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="26" /></filter>
          <marker id="punta" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0 1 L10 5 L0 9Z" fill="var(--tinta-3)" />
          </marker>
        </defs>

        {/* 1. Lóbulos (solo el halo; el nombre va en la capa de rótulos) */}
        {col.lobulos.map((l) => <circle key={l.grupo} cx={l.x} cy={l.y} r={l.r * 0.86} fill={colorProyecto(l.grupo)} filter="url(#difuso)" class="lobulo" />)}

        {/* 2. Enlaces */}
        <g>
          {geo.map(({ e, d, mx, my }) => {
            const t = TRAZO[e.type as LinkType]
            const encendido = !cerca || (cerca.has(e.from_document_id) && cerca.has(e.to_document_id) && (e.from_document_id === activo || e.to_document_id === activo))
            return (
              <g key={`${e.from_document_id}-${e.to_document_id}-${e.type}`} class={`arista${e.cross_project ? ' cruce' : ''}${encendido ? '' : ' tenue'}${e.type === 'contradice' ? ' contradice' : ''}`}>
                <path data-arista d={d} fill="none" stroke-width={t.width + (e.cross_project ? 0.4 : 0)} stroke-dasharray={t.dash} marker-end={t.arrow ? 'url(#punta)' : undefined} />
                {e.cross_project && <circle cx={mx} cy={my} r="3.4" class="marca-cruce" />}
              </g>
            )
          })}
        </g>
        <g ref={capaImpulsos} />

        {/* 3. Documentos */}
        {nodos.map((n) => {
          const p = col.pos.get(n.document_id)
          if (!p) return null
          const r = radio(n)
          const color = colorProyecto(n.project_id)
          const tenue = (cerca && !cerca.has(n.document_id)) || apagados.has(n.document_id)
          return (
            <g
              key={n.document_id}
              class={`nodo${tenue ? ' tenue' : ''}${foco === n.document_id ? ' elegido' : ''}`}
              onPointerEnter={() => setHover(n.document_id)}
              onPointerLeave={() => setHover(null)}
              onClick={(ev) => { ev.stopPropagation(); onElegir(n.document_id) }}
            >
              <title>{n.title}</title>
              <circle cx={p.x} cy={p.y} r={r * 1.9} fill={color} class="halo" />
              {(n.pinned || foco === n.document_id) && <circle cx={p.x} cy={p.y} r={r + 5} fill="none" class="anillo" />}
              {forma(n, p.x, p.y, r, color)}
            </g>
          )
        })}

        {/* 4. Rótulos encima de todo, con halo del color del lienzo */}
        <g class="rotulos" aria-hidden="true">
          {col.lobulos.map((l) => {
            const s = sitioRotulos.get(l.grupo)!
            return <text key={`l-${l.grupo}`} x={s.x} y={s.y} text-anchor="middle" class={`rotulo-lobulo${cerca ? ' tenue' : ''}`} style={{ fontSize: `${altoLobulo}px`, strokeWidth: `${6 * escalaTexto}px` }}>{nombres.get(l.grupo)}</text>
          })}
          {rotulos.map((r) => {
            const n = r.n
            const tenue = (cerca && !cerca.has(n.document_id)) || apagados.has(n.document_id)
            return <text key={`r-${n.document_id}`} x={r.x} y={r.y} text-anchor={r.anchor} class={`rotulo-nodo${tenue ? ' tenue' : ''}${foco === n.document_id ? ' elegido' : ''}`} style={{ fontSize: `${r.t}px`, strokeWidth: `${5 * escalaTexto}px` }}>{r.texto}</text>
          })}
        </g>
      </svg>
      <div class="zoom">
        <button class="boton peque" onClick={() => zoom(1 / 1.3)} aria-label="Acercar">+</button>
        <button class="boton peque" onClick={() => zoom(1.3)} aria-label="Alejar">−</button>
        <button class="boton peque" onClick={() => { const v = encajar(); if (v) setVista(v) }}>Encajar</button>
      </div>
    </div>
  )
}
