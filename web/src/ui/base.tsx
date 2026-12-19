// Componentes base y vocabulario compartido de la web.
import type { ComponentChildren, JSX } from 'preact'
import { useCallback, useEffect, useState } from 'preact/hooks'
import { ApiError, usaFalsa, type DocType, type LinkType } from '../api'
import { ir } from '../app/ruta'

// ——— Vocabulario en español llano ———
export const TIPOS: DocType[] = ['episodio', 'nota', 'hecho', 'decision', 'guia', 'concepto']
export const NOMBRE_TIPO: Record<DocType, string> = {
  episodio: 'Episodio', nota: 'Nota', hecho: 'Hecho', decision: 'Decisión', guia: 'Guía', concepto: 'Concepto',
}
export const QUE_ES_TIPO: Record<DocType, string> = {
  episodio: 'Qué pasó', nota: 'Apunte temporal', hecho: 'Algo comprobado', decision: 'Qué se decidió', guia: 'Cómo se hace', concepto: 'Tema común',
}
export const ENLACES: LinkType[] = ['relaciona', 'depende_de', 'parte_de', 'contradice', 'sustituye', 'se_basa_en']
export const NOMBRE_ENLACE: Record<LinkType, string> = {
  relaciona: 'Relaciona', depende_de: 'Depende de', parte_de: 'Parte de', contradice: 'Contradice', sustituye: 'Sustituye', se_basa_en: 'Se basa en',
}
/** Cómo se lee un enlace visto desde el otro extremo. */
export const NOMBRE_ENLACE_INVERSO: Record<LinkType, string> = {
  relaciona: 'Relaciona', depende_de: 'Lo necesita', parte_de: 'Lo contiene', contradice: 'Le contradice', sustituye: 'Sustituido por', se_basa_en: 'Lo usa como base',
}

/** Color de lóbulo por proyecto: el personal siempre ámbar; el resto, por orden. */
const ordenLobulo = new Map<string, number>()
let personal = ''
/** Se llama al cargar la lista de proyectos: el color de cada uno queda fijo en toda la web. */
export function registrarProyectos(lista: { project_id: string; kind: 'personal' | 'project' }[]) {
  for (const p of lista) {
    if (p.kind === 'personal') personal = p.project_id
    else if (!ordenLobulo.has(p.project_id)) ordenLobulo.set(p.project_id, (ordenLobulo.size % 6) + 1)
  }
}
export function colorProyecto(project_id: string, kind?: 'personal' | 'project'): string {
  if (kind === 'personal' || project_id === personal) return 'var(--lobulo-0)'
  if (!ordenLobulo.has(project_id)) ordenLobulo.set(project_id, (ordenLobulo.size % 6) + 1)
  return `var(--lobulo-${ordenLobulo.get(project_id)})`
}

// ——— Fechas ———
/** Con los datos de ejemplo, «hoy» es fijo para que las capturas no cambien; con el servidor real, la hora del equipo. */
const hoy = () => (usaFalsa ? new Date('2026-12-18T12:00:00') : new Date())
export function haceCuanto(iso: string | null): string {
  if (!iso) return 'Nunca'
  const dias = Math.round((hoy().getTime() - new Date(iso).getTime()) / 86400000)
  if (dias <= 0) return 'Hoy'
  if (dias === 1) return 'Ayer'
  if (dias < 7) return `Hace ${dias} días`
  if (dias < 30) return `Hace ${Math.round(dias / 7)} sem.`
  return new Date(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })
}
export const fecha = (iso: string) => new Date(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })

// ——— Glifos: la forma dice el tipo, nunca solo el color ———
export function Glifo({ type, size = 14, color = 'currentColor' }: { type: DocType; size?: number; color?: string }) {
  const s = size
  const c = s / 2
  const forma: Record<DocType, JSX.Element> = {
    episodio: <><circle cx={c} cy={c} r={c - 1.5} fill="none" stroke={color} stroke-width="1.6" /><circle cx={c} cy={c} r={c * 0.32} fill={color} /></>,
    nota: <circle cx={c} cy={c} r={c - 1.5} fill="none" stroke={color} stroke-width="1.6" stroke-dasharray="2.2 2" />,
    hecho: <circle cx={c} cy={c} r={c - 1} fill={color} />,
    decision: <path d={`M${c} 0.8 L${s - 0.8} ${c} L${c} ${s - 0.8} L0.8 ${c}Z`} fill={color} />,
    guia: <path d={`M2 1.5 L${s - 1.5} ${c} L2 ${s - 1.5}Z`} fill={color} stroke={color} stroke-width="1" stroke-linejoin="round" />,
    concepto: <path d={hexagono(c, c, c - 0.8)} fill="none" stroke={color} stroke-width="2" />,
  }
  return <svg width={s} height={s} viewBox={`0 0 ${s} ${s}`} aria-hidden="true" style={{ flex: 'none' }}>{forma[type]}</svg>
}
export function hexagono(x: number, y: number, r: number) {
  return Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 3) * i + Math.PI / 6
    return `${i ? 'L' : 'M'}${(x + r * Math.cos(a)).toFixed(2)} ${(y + r * Math.sin(a)).toFixed(2)}`
  }).join(' ') + 'Z'
}

export function Tipo({ type }: { type: DocType }) {
  return <span class="tipo"><Glifo type={type} size={12} />{NOMBRE_TIPO[type]}</span>
}

/** Muestra del trazo de cada tipo de enlace (igual que en el grafo). */
export const TRAZO: Record<LinkType, { dash?: string; width: number; arrow: boolean }> = {
  relaciona: { width: 1.2, arrow: false },
  depende_de: { width: 1.4, arrow: true },
  parte_de: { width: 2.4, arrow: false },
  contradice: { dash: '1 3', width: 2, arrow: false },
  sustituye: { dash: '7 4', width: 1.4, arrow: true },
  se_basa_en: { dash: '2 3', width: 1.4, arrow: true },
}
export function MuestraEnlace({ type, color = 'currentColor' }: { type: LinkType; color?: string }) {
  const t = TRAZO[type]
  return (
    <svg width="28" height="10" viewBox="0 0 28 10" aria-hidden="true" style={{ flex: 'none' }}>
      <line x1="1" y1="5" x2={t.arrow ? 21 : 27} y2="5" stroke={type === 'contradice' ? 'var(--peligro)' : color} stroke-width={t.width} stroke-dasharray={t.dash} stroke-linecap="round" />
      {t.arrow && <path d="M20 1.5 L27 5 L20 8.5Z" fill={color} />}
    </svg>
  )
}

// ——— Iconos de interfaz (trazo fino, 20 px) ———
const ICONOS: Record<string, string> = {
  inicio: 'M3.5 9.5 10 4l6.5 5.5V16a1 1 0 0 1-1 1h-3.5v-4.5h-4V17H4.5a1 1 0 0 1-1-1z',
  buscar: 'M9 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12zm4.3-1.7L17 17',
  grafo: 'M5 6a2 2 0 1 0 0-4 2 2 0 0 0 0 4zm10 3a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM7 18a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM6.6 5.1l6.6 1.8M5.5 6l1.1 8M13.6 8.5 8.4 14.6',
  bandeja: 'M3 11h4l1.5 2.5h3L13 11h4M4.5 4.5h11L17 11v4.5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V11z',
  agentes: 'M7 3v3M13 3v3M5 6h10v4a5 5 0 0 1-10 0zM10 15v2.5',
  admin: 'M10 2.5 16 5v4.5c0 4-2.6 6.6-6 8-3.4-1.4-6-4-6-8V5z',
  mas: 'M10 4v12M4 10h12',
  flecha: 'M8 5l5 5-5 5',
  atras: 'M12 5l-5 5 5 5',
  cerrar: 'M5 5l10 10M15 5 5 15',
  pin: 'M7 3h6l-1 5 3 3H5l3-3zM10 11v6',
  copiar: 'M7 7V4.5A1.5 1.5 0 0 1 8.5 3h7A1.5 1.5 0 0 1 17 4.5v7a1.5 1.5 0 0 1-1.5 1.5H13M4.5 7h7A1.5 1.5 0 0 1 13 8.5v7a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 3 15.5v-7A1.5 1.5 0 0 1 4.5 7z',
  sol: 'M10 13.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM10 2v2M10 16v2M2 10h2M16 10h2M4.3 4.3l1.4 1.4M14.3 14.3l1.4 1.4M4.3 15.7l1.4-1.4M14.3 5.7l1.4-1.4',
  luna: 'M16.5 12.5A7 7 0 0 1 7.5 3.5a7 7 0 1 0 9 9z',
  lista: 'M7 5h10M7 10h10M7 15h10M3.5 5h.01M3.5 10h.01M3.5 15h.01',
  filtros: 'M3 5h14M6 10h8M8.5 15h3',
  repo: 'M6 3v9a3 3 0 1 0 2 0V8.5c0 1.5 1 2.5 3 2.5h1a3 3 0 1 0 0-2h-1c-1.2 0-2-.6-2-2V3',
  salir: 'M8 4H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3M12 6l4 4-4 4M16 10H8',
}
export function Icono({ n, size = 20 }: { n: keyof typeof ICONOS | string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style={{ flex: 'none' }}>
      <path d={ICONOS[n] ?? ''} />
    </svg>
  )
}

// ——— Enlace interno ———
export function A({ href, children, class: cls, ...resto }: { href: string; children: ComponentChildren; class?: string; 'aria-current'?: 'page' | undefined; title?: string; style?: string | Record<string, string> }) {
  return (
    <a href={href} class={cls} {...resto} onClick={(e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
      e.preventDefault(); ir(href)
    }}>{children}</a>
  )
}

// ——— Carga de datos con sus estados ———
export type Carga<T> =
  | { estado: 'cargando' }
  | { estado: 'listo'; datos: T }
  | { estado: 'error'; error: ApiError }

export function useCarga<T>(fn: () => Promise<T>, deps: unknown[]): [Carga<T>, () => void, (t: T) => void] {
  const [c, setC] = useState<Carga<T>>({ estado: 'cargando' })
  const [vuelta, setVuelta] = useState(0)
  useEffect(() => {
    let vivo = true
    setC({ estado: 'cargando' }) // nunca se enseña un resultado de otro ámbito mientras carga
    fn().then(
      (datos) => vivo && setC({ estado: 'listo', datos }),
      (e) => vivo && setC({ estado: 'error', error: e instanceof ApiError ? e : new ApiError('NETWORK', 'No hay conexión con Atlas.') }),
    )
    return () => { vivo = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, vuelta])
  const reintentar = useCallback(() => setVuelta((v) => v + 1), [])
  const poner = useCallback((datos: T) => setC({ estado: 'listo', datos }), [])
  return [c, reintentar, poner]
}

export function Esqueleto({ filas = 5 }: { filas?: number }) {
  return (
    <div class="esqueleto" aria-busy="true" aria-label="Cargando">
      {Array.from({ length: filas }, (_, i) => <span style={{ width: `${88 - ((i * 23) % 40)}%` }} />)}
    </div>
  )
}

export function Vacio({ titulo, children, accion }: { titulo: string; children?: ComponentChildren; accion?: ComponentChildren }) {
  return <div class="estado"><h2>{titulo}</h2>{children && <p>{children}</p>}{accion}</div>
}

/** Error de red o sin permiso. Un documento oculto y uno que no existe se ven igual. */
export function Fallo({ error, reintentar }: { error: ApiError; reintentar?: () => void }) {
  if (error.code === 'NOT_FOUND' || error.code === 'FORBIDDEN') {
    return (
      <div class="estado">
        <h2>No lo encontramos</h2>
        <p>No existe o ya no tienes acceso. Si alguien te lo compartió, pídele que lo vuelva a hacer.</p>
        <A class="boton" href="/">Volver al inicio</A>
      </div>
    )
  }
  return (
    <div class="estado" role="alert">
      <h2>No hemos podido cargarlo</h2>
      <p>{error.code === 'NETWORK' ? 'Parece un problema de conexión. Lo que tenías escrito no se ha perdido.' : error.message}</p>
      {reintentar && <button class="boton principal" onClick={reintentar}>Reintentar</button>}
    </div>
  )
}

export function useTostada(): [string | null, (m: string) => void] {
  const [msg, setMsg] = useState<string | null>(null)
  useEffect(() => {
    if (!msg) return
    const t = setTimeout(() => setMsg(null), 2600)
    return () => clearTimeout(t)
  }, [msg])
  return [msg, setMsg]
}
export function Tostada({ msg }: { msg: string | null }) {
  return msg ? <div class="tostada" role="status">{msg}</div> : null
}

export function Copiar({ texto, rotulo = 'Copiar' }: { texto: string; rotulo?: string }) {
  const [hecho, setHecho] = useState(false)
  return (
    <button class="boton peque" type="button" onClick={async () => {
      try { await navigator.clipboard.writeText(texto) } catch { /* sin permiso de portapapeles: el texto sigue a la vista */ }
      setHecho(true); setTimeout(() => setHecho(false), 1800)
    }}>
      <Icono n="copiar" size={16} />{hecho ? 'Copiado' : rotulo}
    </button>
  )
}

/** Casilla de las fichas que se eligen (`.ficha .marca-sel`): un trazo en SVG, que el carácter ✓ no se lee en 14 px. */
export const Marca = ({ si }: { si: boolean }) => (
  <span class="marca-sel" aria-hidden="true">
    {si && <svg width="10" height="10" viewBox="0 0 10 10"><path d="M2 5.2 4.2 7.4 8 2.8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" /></svg>}
  </span>
)