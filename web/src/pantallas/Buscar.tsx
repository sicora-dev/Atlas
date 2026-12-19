// Buscar: una sola caja. Se busca a la vez por palabras y por ideas parecidas; cada resultado dice por qué ha salido.
import { useEffect, useState } from 'preact/hooks'
import { api, type DocType, type Project, type SearchResult } from '../api'
import { A, colorProyecto, Esqueleto, Fallo, Glifo, Icono, NOMBRE_TIPO, TIPOS, useCarga, Vacio, type Carga } from '../ui/base'

const normalizar = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

const MOTIVO: Record<SearchResult['match'], string> = { palabras: 'Tiene tus palabras', significado: 'Habla de lo mismo', ambos: 'Tiene tus palabras y habla de lo mismo' }

export function Buscar() {
  const inicial = new URLSearchParams(location.search).get('q') ?? ''
  const [q, setQ] = useState(inicial)
  const [consulta, setConsulta] = useState(inicial)
  const [proys, setProys] = useState<Set<string>>(new Set())
  const [tipos, setTipos] = useState<Set<DocType>>(new Set())
  const [proyectos] = useCarga(() => api.proyectos(), [])
  const [res, setRes] = useState<Carga<SearchResult[]> | null>(null)
  const [vuelta, setVuelta] = useState(0)

  useEffect(() => { const t = setTimeout(() => setConsulta(q), 300); return () => clearTimeout(t) }, [q])
  useEffect(() => {
    const url = new URL(location.href)
    if (consulta) url.searchParams.set('q', consulta); else url.searchParams.delete('q')
    history.replaceState(null, '', url)
    if (!consulta.trim()) { setRes(null); return }
    let vivo = true
    setRes({ estado: 'cargando' })
    api.buscar(consulta, { project_ids: [...proys], types: [...tipos] }).then(
      (datos) => vivo && setRes({ estado: 'listo', datos }),
      (error) => vivo && setRes({ estado: 'error', error }),
    )
    return () => { vivo = false }
  }, [consulta, proys, tipos, vuelta])

  const alternar = <T,>(s: Set<T>, v: T, set: (x: Set<T>) => void) => { const n = new Set(s); n.has(v) ? n.delete(v) : n.add(v); set(n) }
  const lista: Project[] = proyectos.estado === 'listo' ? proyectos.datos : []

  return (
    <div class="pagina estrecha buscar">
      <h1 class="titulo-pagina">Buscar</h1>
      <form role="search" class="busqueda-grande" onSubmit={(e) => { e.preventDefault(); setConsulta(q) }}>
        <label class="oculto-visual" for="q">Qué buscas</label>
        <Icono n="buscar" />
        <input id="q" class="entrada grande" autoFocus value={q} placeholder="Escribe con tus palabras: «qué hacer si se cae la web»" onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
      </form>
      <p class="ayuda-busqueda">Busca las palabras exactas y también lo que habla de lo mismo con otras palabras.</p>

      <details class="refinar">
        <summary>Acotar{proys.size + tipos.size ? ` (${proys.size + tipos.size})` : ''}</summary>
        <div class="refinar-dentro">
          <div class="fichas" role="group" aria-label="Proyectos">
            {lista.map((p) => <button class="ficha" aria-pressed={proys.has(p.project_id)} onClick={() => alternar(proys, p.project_id, setProys)}><span class="proyecto-punto" style={{ background: colorProyecto(p.project_id, p.kind) }} />{p.name}</button>)}
          </div>
          <div class="fichas" role="group" aria-label="Tipos">
            {TIPOS.map((t) => <button class="ficha" aria-pressed={tipos.has(t)} onClick={() => alternar(tipos, t, setTipos)}><Glifo type={t} size={12} />{NOMBRE_TIPO[t]}</button>)}
          </div>
        </div>
      </details>

      {res === null && (
        <div class="sin-buscar">
          <p class="q">Prueba con:</p>
          <div class="fichas">{['caída de la web', 'cómo cobrar', 'avisos en el móvil', 'impuestos'].map((s) => <button class="ficha" onClick={() => setQ(s)}>{s}</button>)}</div>
        </div>
      )}
      {res?.estado === 'cargando' && <Esqueleto filas={6} />}
      {res?.estado === 'error' && <Fallo error={res.error} reintentar={() => setVuelta(vuelta + 1)} />}
      {res?.estado === 'listo' && res.datos.length === 0 && (
        <Vacio titulo="No hay resultados que puedas ver">Prueba con otras palabras{proys.size || tipos.size ? ' o quita algún filtro' : ''}.</Vacio>
      )}
      {res?.estado === 'listo' && res.datos.length > 0 && (
        <>
          <p class="cuenta-res">{res.datos.length} {res.datos.length === 1 ? 'resultado' : 'resultados'}</p>
          <ol class="resultados">
            {res.datos.map((r) => (
              <li>
                <A href={`/documentos/${r.document.document_id}`} class="resultado">
                  <span class="res-cab">
                    <Glifo type={r.document.type} size={13} color={colorProyecto(r.document.project_id)} />
                    <span class="res-titulo">{r.document.title}</span>
                    {r.pinned && <Icono n="pin" size={14} />}
                  </span>
                  <span class="res-frag"><Resaltar texto={r.snippet} q={consulta} /></span>
                  <span class="m">
                    <span>{NOMBRE_TIPO[r.document.type]} · {r.document.project_name}</span>
                    <span class={`motivo-res ${r.match}`}>{MOTIVO[r.match]}</span>
                  </span>
                </A>
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  )
}

function Resaltar({ texto, q }: { texto: string; q: string }) {
  const palabras = normalizar(q).split(/[^a-zñ0-9]+/).filter((w) => w.length > 2)
  if (!palabras.length) return <>{texto}</>
  const norm = normalizar(texto)
  const marcas: [number, number][] = []
  for (const w of palabras) { let i = norm.indexOf(w); while (i >= 0) { marcas.push([i, i + w.length]); i = norm.indexOf(w, i + 1) } }
  marcas.sort((a, b) => a[0] - b[0])
  const out = []
  let pos = 0
  for (const [a, b] of marcas) { if (a < pos) continue; out.push(texto.slice(pos, a), <mark>{texto.slice(a, b)}</mark>); pos = b }
  out.push(texto.slice(pos))
  return <>{out}</>
}
