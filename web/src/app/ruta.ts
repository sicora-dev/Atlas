// Enrutado mínimo con la History API. Sin nombres de documentos en la dirección: solo identificadores.
import { useEffect, useState } from 'preact/hooks'

const oyentes = new Set<() => void>()

export function ir(href: string) {
  const actual = location.pathname + location.search
  if (href !== actual) history.pushState(null, '', conParametros(href))
  window.scrollTo(0, 0)
  oyentes.forEach((f) => f())
}

/** Conserva `tema`, `simular` y `falsa` al navegar: sirven para revisar estados y capturas. */
function conParametros(href: string) {
  const ahora = new URLSearchParams(location.search)
  const url = new URL(href, location.origin)
  for (const k of ['tema', 'simular', 'muchos', 'falsa']) {
    const v = ahora.get(k)
    if (v && !url.searchParams.has(k)) url.searchParams.set(k, v)
  }
  return url.pathname + url.search + url.hash
}

export function useRuta(): string {
  const [ruta, setRuta] = useState(location.pathname)
  useEffect(() => {
    const f = () => setRuta(location.pathname)
    oyentes.add(f)
    window.addEventListener('popstate', f)
    return () => { oyentes.delete(f); window.removeEventListener('popstate', f) }
  }, [])
  return ruta
}

export function coincide(patron: string, ruta: string): Record<string, string> | null {
  const a = patron.split('/').filter(Boolean)
  const b = ruta.split('/').filter(Boolean)
  if (a.length !== b.length) return null
  const p: Record<string, string> = {}
  for (let i = 0; i < a.length; i++) {
    const x = a[i]!, y = b[i]!
    if (x.startsWith(':')) p[x.slice(1)] = decodeURIComponent(y)
    else if (x !== y) return null
  }
  return p
}
