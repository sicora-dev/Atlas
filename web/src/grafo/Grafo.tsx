// Pantalla del grafo: filtros, foco en un documento con sus vecinos, lista alternativa
// y aviso para acotar si la selección pasa de 500 documentos o 2.000 enlaces.
// Escena grande (too_big): el aviso deja elegir proyectos y tipos y se vuelve a pedir el grafo filtrado en el servidor.
// Desde ese momento, cada filtro del panel se pide también al servidor (CONTRATO-API, «Firma nueva de grafo()»).
import type { ComponentChildren } from 'preact'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { api, type GraphEdge, type GraphFilters, type GraphNode, type GraphScene, type LinkType, type DocType, type Project } from '../api'
import {
  A, colorProyecto, ENLACES, Esqueleto, Fallo, Glifo, Icono, Marca, MuestraEnlace, NOMBRE_ENLACE, NOMBRE_ENLACE_INVERSO,
  NOMBRE_TIPO, TIPOS, useCarga, Vacio,
} from '../ui/base'
import { colocar } from './layout'
import { Escena } from './Escena'

const LIMITE_NODOS = 500
const LIMITE_ENLACES = 2000
/** En español, 2.000 lleva punto (toLocaleString('es-ES') no agrupa los números de cuatro cifras). */
const MIL = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.')

/** Lo que manda la web al servidor: sin filtros vacíos, para que la dirección diga solo lo elegido. */
const limpiar = (f: GraphFilters): GraphFilters => ({
  ...(f.project_ids?.length ? { project_ids: f.project_ids } : {}),
  ...(f.types?.length ? { types: f.types } : {}),
  ...(f.link_types?.length ? { link_types: f.link_types } : {}),
  ...(f.cross_only ? { cross_only: true } : {}),
})

export function Grafo() {
  // null = la escena entera. Con filtros, el servidor solo manda lo elegido.
  const [filtros, setFiltros] = useState<GraphFilters | null>(null)
  const clave = JSON.stringify(filtros)
  const [proyectos, reintentarProyectos] = useCarga(() => api.proyectos(), [])
  const [carga, reintentar] = useCarga(() => api.grafo(filtros ?? undefined), [clave])
  // La última escena dibujada se queda en pantalla mientras llega la nueva: cambiar un filtro no borra el dibujo.
  const [ultima, setUltima] = useState<GraphScene | null>(null)
  useEffect(() => { if (carga.estado === 'listo' && !carga.datos.too_big) setUltima(carga.datos) }, [carga])

  const pedir = (f: GraphFilters) => setFiltros(limpiar(f))
  const enServidor = filtros !== null
  const cabecera = (cuerpo: ComponentChildren) => <div class="pagina"><h1 class="titulo-pagina">Grafo</h1>{cuerpo}</div>

  let contenido: ComponentChildren
  if (proyectos.estado === 'error') contenido = cabecera(<Fallo error={proyectos.error} reintentar={reintentarProyectos} />)
  else if (carga.estado === 'error') contenido = cabecera(<Fallo error={carga.error} reintentar={reintentar} />)
  else if (proyectos.estado === 'cargando' || (carga.estado === 'cargando' && !(enServidor && ultima))) contenido = cabecera(<Esqueleto filas={6} />)
  else if (carga.estado === 'listo' && carga.datos.too_big) {
    contenido = <Demasiado proyectos={proyectos.datos} inicial={filtros} sigue={enServidor} onDibujar={pedir} />
  } else {
    const escena = carga.estado === 'listo' ? carga.datos : ultima!
    contenido = (
      <GrafoListo
        escena={escena}
        proyectos={proyectos.datos}
        servidor={enServidor ? { filtros: filtros!, pedir, pidiendo: carga.estado === 'cargando' } : undefined}
      />
    )
  }
  return <div class="pantalla-grafo">{contenido}</div>
}

/** El servidor no manda nada si la escena pasa de 500 documentos o 2.000 enlaces (too_big): aquí se elige qué pedir. */
function Demasiado({ proyectos, inicial, sigue, onDibujar }: {
  proyectos: Project[]; inicial: GraphFilters | null; sigue: boolean; onDibujar: (f: GraphFilters) => void
}) {
  const [selProy, setSelProy] = useState<Set<string>>(() => new Set(inicial?.project_ids ?? []))
  const [selTipos, setSelTipos] = useState<Set<DocType>>(() => new Set(inicial?.types ?? []))
  const alternar = <T,>(s: Set<T>, v: T, set: (x: Set<T>) => void) => { const n = new Set(s); if (n.has(v)) n.delete(v); else n.add(v); set(n) }
  const nada = !selProy.size && !selTipos.size
  const orden = [...proyectos].sort((a, b) => (a.kind === 'personal' ? -1 : b.kind === 'personal' ? 1 : a.name.localeCompare(b.name, 'es')))
  const dibujar = (e: Event) => {
    e.preventDefault()
    if (nada) return
    onDibujar({ ...(inicial ?? {}), project_ids: [...selProy], types: TIPOS.filter((t) => selTipos.has(t)) })
  }
  return (
    <div class="pagina estrecha demasiado">
      <h1 class="titulo-pagina">Grafo</h1>
      <form class="acotar" onSubmit={dibujar} aria-labelledby="acotar-titulo">
        <div class="acotar-cab">
          <h2 id="acotar-titulo">{sigue ? 'Con esta selección sigue habiendo demasiado' : 'Hay demasiado para dibujarlo a la vez'}</h2>
          <p>
            Pasa de {LIMITE_NODOS} documentos o de {MIL(LIMITE_ENLACES)} enlaces.{' '}
            {sigue ? 'Quita algún proyecto o elige menos tipos.' : 'Elige qué quieres ver y Atlas te mandará solo eso.'}
          </p>
        </div>

        <fieldset>
          <legend>Proyectos</legend>
          <div class="fichas">
            {orden.map((p) => (
              <button type="button" class="ficha" aria-pressed={selProy.has(p.project_id)} onClick={() => alternar(selProy, p.project_id, setSelProy)}>
                <Marca si={selProy.has(p.project_id)} />
                <span class="proyecto-punto" style={{ background: colorProyecto(p.project_id, p.kind) }} />{p.name}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend>Tipos de documento <span class="q">· si no eliges ninguno, entran todos</span></legend>
          <div class="fichas">
            {TIPOS.map((t) => (
              <button type="button" class="ficha" aria-pressed={selTipos.has(t)} onClick={() => alternar(selTipos, t, setSelTipos)}>
                <Marca si={selTipos.has(t)} /><Glifo type={t} size={12} />{NOMBRE_TIPO[t]}
              </button>
            ))}
          </div>
        </fieldset>

        <div class="fila-botones">
          <button class="boton principal" disabled={nada} aria-describedby={nada ? 'acotar-ayuda' : undefined}>Dibujar esta selección</button>
          <A class="boton texto" href="/buscar">O busca lo que te interesa</A>
        </div>
        {nada && <p id="acotar-ayuda" class="ayuda">Elige al menos un proyecto o un tipo.</p>}
      </form>
    </div>
  )
}

/** Modo servidor: los filtros del panel se piden de nuevo al cerebro (escena grande). */
interface Servidor { filtros: GraphFilters; pedir: (f: GraphFilters) => void; pidiendo: boolean }

function GrafoListo({ escena, proyectos, servidor }: { escena: GraphScene; proyectos: Project[]; servidor?: Servidor }) {
  // Proyectos con algo dibujado. El nombre viene en cada nodo: también los de proyectos de los que solo ves documentos sueltos.
  // Con la escena filtrada en el servidor salen todos tus proyectos: así se puede añadir uno que no se pidió.
  const conServidor = !!servidor
  const deProyectos = useMemo(() => {
    const vistos = new Map<string, { project_id: string; name: string; kind: Project['kind'] }>()
    if (conServidor) for (const p of proyectos) vistos.set(p.project_id, { project_id: p.project_id, name: p.name, kind: p.kind })
    for (const n of escena.nodes) {
      if (vistos.has(n.project_id)) continue
      const p = proyectos.find((x) => x.project_id === n.project_id)
      vistos.set(n.project_id, { project_id: n.project_id, name: p?.name ?? n.project_name, kind: p?.kind ?? 'project' })
    }
    return [...vistos.values()]
  }, [escena, proyectos, conServidor])
  const f = servidor?.filtros
  const [selProy, setSelProy] = useState<Set<string>>(() => new Set(f?.project_ids?.length ? f.project_ids : deProyectos.map((p) => p.project_id)))
  const [selTipos, setSelTipos] = useState<Set<DocType>>(() => new Set(f?.types?.length ? f.types : TIPOS))
  const [selEnlaces, setSelEnlaces] = useState<Set<LinkType>>(() => new Set(f?.link_types?.length ? f.link_types : ENLACES))
  const [soloCruces, setSoloCruces] = useState(f?.cross_only ?? false)
  const [foco, setFoco] = useState<string | null>(null)
  const [soloVecinos, setSoloVecinos] = useState(false)
  const [lista, setLista] = useState(false)
  const [filtrosAbiertos, setFiltrosAbiertos] = useState(false)

  // Escena grande: cada cambio de filtro se pide al servidor (con una pausa corta, por si se tocan varios seguidos).
  // Sin ningún proyecto o ningún tipo no se pide nada: el dibujo se queda vacío con su aviso.
  const primera = useRef(true)
  useEffect(() => {
    if (!servidor) return
    if (primera.current) { primera.current = false; return }
    if (!selProy.size || !selTipos.size) return
    const t = setTimeout(() => servidor.pedir({
      project_ids: deProyectos.map((p) => p.project_id).filter((id) => selProy.has(id)),
      types: selTipos.size === TIPOS.length ? [] : TIPOS.filter((x) => selTipos.has(x)),
      link_types: selEnlaces.size === ENLACES.length ? [] : ENLACES.filter((x) => selEnlaces.has(x)),
      cross_only: soloCruces,
    }), 300)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selProy, selTipos, selEnlaces, soloCruces])

  const nombres = useMemo(() => new Map([...escena.nodes.map((n) => [n.project_id, n.project_name] as const), ...proyectos.map((p) => [p.project_id, p.name] as const)]), [escena, proyectos])
  const porId = useMemo(() => new Map(escena.nodes.map((n) => [n.document_id, n])), [escena])

  // Conjunto de nodos: filtros generales, o el foco con todos sus vecinos legibles (de cualquier proyecto)
  const { nodos, aristas, apagados } = useMemo(() => {
    let nodos: GraphNode[]
    if (foco && soloVecinos) {
      const ids = new Set([foco])
      for (const e of escena.edges) {
        if (!selEnlaces.has(e.type)) continue
        if (e.from_document_id === foco) ids.add(e.to_document_id)
        if (e.to_document_id === foco) ids.add(e.from_document_id)
      }
      nodos = escena.nodes.filter((n) => ids.has(n.document_id))
    } else {
      nodos = escena.nodes.filter((n) => selProy.has(n.project_id) && selTipos.has(n.type))
    }
    const ids = new Set(nodos.map((n) => n.document_id))
    const todas = escena.edges.filter((e) => ids.has(e.from_document_id) && ids.has(e.to_document_id))
    const aristas = todas.filter((e) => selEnlaces.has(e.type) && (!soloCruces || e.cross_project))
    const conArista = new Set(aristas.flatMap((e) => [e.from_document_id, e.to_document_id]))
    const apagados = soloCruces ? new Set(nodos.filter((n) => !conArista.has(n.document_id)).map((n) => n.document_id)) : new Set<string>()
    return { nodos, aristas, apagados, todas }
  }, [escena, selProy, selTipos, selEnlaces, soloCruces, foco, soloVecinos])

  const demasiados = nodos.length > LIMITE_NODOS || aristas.length > LIMITE_ENLACES
  // La colocación solo depende de qué documentos se ven, no de los filtros de enlace: el dibujo no salta
  const claveNodos = nodos.map((n) => n.document_id).join(',')
  const col = useMemo(() => {
    if (demasiados) return null
    const ids = new Set(nodos.map((n) => n.document_id))
    const internas = escena.edges.filter((e) => ids.has(e.from_document_id) && ids.has(e.to_document_id))
    return colocar(
      nodos.map((n) => ({ id: n.document_id, grupo: n.project_id, grado: n.degree })),
      internas.map((e) => ({ a: e.from_document_id, b: e.to_document_id, cruce: e.cross_project })),
      proyectos.map((p) => p.project_id),
      proyectos.find((p) => p.kind === 'personal')?.project_id,
      typeof matchMedia !== 'undefined' && matchMedia('(max-width: 860px)').matches,
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [claveNodos, demasiados])

  const alternar = <T,>(s: Set<T>, v: T, set: (x: Set<T>) => void) => {
    const n = new Set(s)
    if (n.has(v)) n.delete(v); else n.add(v)
    set(n)
    setFoco(null); setSoloVecinos(false) // una selección que ya no vale se desecha
  }
  const nFiltros = (deProyectos.length - selProy.size) + (TIPOS.length - selTipos.size) + (ENLACES.length - selEnlaces.size) + (soloCruces ? 1 : 0)
  const elegido = foco ? porId.get(foco) ?? null : null

  if (!escena.nodes.length && !servidor) {
    return (
      <div class="pagina">
        <h1 class="titulo-pagina">Grafo</h1>
        <Vacio titulo="Aún no hay documentos que dibujar" accion={<A class="boton principal" href="/">Ir a tus proyectos</A>}>
          Cada documento será un punto y cada enlace, una línea. Empieza escribiendo uno en tu cerebro o en un proyecto.
        </Vacio>
      </div>
    )
  }

  return (
    <div class={`grafo${filtrosAbiertos ? ' con-filtros' : ''}`}>
      <aside class="filtros" aria-label="Filtros del grafo">
        <div class="filtros-cab">
          <h1 class="titulo-grafo">Grafo</h1>
          <p class="cuenta-grafo" aria-live="polite">{servidor?.pidiendo ? 'Pidiendo a Atlas…' : `${nodos.length} documentos · ${aristas.length} enlaces`}</p>
        </div>
        {servidor && (
          <p class="nota-servidor">
            Tienes demasiado para verlo todo junto. Cada filtro se pide de nuevo a Atlas, que manda solo lo elegido.
          </p>
        )}

        <fieldset>
          <legend>Proyectos</legend>
          <div class="fichas">
            {deProyectos.map((p) => (
              <button class="ficha" aria-pressed={selProy.has(p.project_id)} onClick={() => alternar(selProy, p.project_id, setSelProy)}>
                <span class="proyecto-punto" style={{ background: colorProyecto(p.project_id, p.kind) }} />{p.name}
              </button>
            ))}
          </div>
          <div class="fila-mini">
            <button class="boton texto peque" onClick={() => { setSelProy(new Set(deProyectos.map((p) => p.project_id))); setFoco(null) }}>Todos</button>
            <button class="boton texto peque" onClick={() => { setSelProy(new Set()); setFoco(null) }}>Ninguno</button>
          </div>
        </fieldset>

        <fieldset>
          <legend>Tipos de documento</legend>
          <div class="fichas">
            {TIPOS.map((t) => (
              <button class="ficha" aria-pressed={selTipos.has(t)} onClick={() => alternar(selTipos, t, setSelTipos)}>
                <Glifo type={t} size={12} />{NOMBRE_TIPO[t]}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend>Tipos de enlace</legend>
          <div class="fichas columna">
            {ENLACES.map((t) => (
              <button class="ficha" aria-pressed={selEnlaces.has(t)} onClick={() => alternar(selEnlaces, t, setSelEnlaces)}>
                <MuestraEnlace type={t} />{NOMBRE_ENLACE[t]}
              </button>
            ))}
          </div>
        </fieldset>

        <label class="interruptor">
          <input type="checkbox" checked={soloCruces} onChange={(e) => setSoloCruces((e.target as HTMLInputElement).checked)} />
          <span>Solo conexiones entre proyectos</span>
        </label>
        <p class="leyenda-cruce">
          <svg width="40" height="14" aria-hidden="true"><path d="M2 12 Q20 -4 38 12" fill="none" stroke="var(--tinta-2)" stroke-width="1.6" /><circle cx="20" cy="4" r="3.2" class="marca-cruce" /></svg>
          Las que unen dos proyectos se dibujan en arco y llevan un círculo en medio.
        </p>
      </aside>

      <section class={`lienzo${elegido && !lista ? ' con-panel' : ''}${servidor?.pidiendo ? ' pidiendo' : ''}`} aria-label="Dibujo del grafo" aria-busy={servidor?.pidiendo}>
        <div class="barra-grafo">
          <button class="boton peque solo-movil" onClick={() => setFiltrosAbiertos(!filtrosAbiertos)} aria-expanded={filtrosAbiertos}>
            <Icono n="filtros" size={16} />Filtros{nFiltros ? ` (${nFiltros})` : ''}
          </button>
          <span class="solo-movil cuenta-grafo">{servidor?.pidiendo ? 'Pidiendo…' : `${nodos.length} documentos`}</span>
          <div class="interruptor-vista" role="group" aria-label="Forma de ver">
            <button class="ficha" aria-pressed={!lista} onClick={() => setLista(false)}><Icono n="grafo" size={16} />Dibujo</button>
            <button class="ficha" aria-pressed={lista} onClick={() => setLista(true)}><Icono n="lista" size={16} />Lista</button>
          </div>
        </div>

        {foco && soloVecinos && elegido && (
          <div class="aviso-linea ambar aviso-foco">
            <span>Viendo solo <b>{elegido.title}</b> y sus vecinos, también de otros proyectos.</span>
            <button class="boton texto peque" onClick={() => setSoloVecinos(false)}>Volver a todo</button>
          </div>
        )}

        {demasiados && !lista && (
          <div class="estado">
            <h2>Hay demasiados para dibujarlos bien</h2>
            <p>Esta selección tiene {nodos.length.toLocaleString('es-ES')} documentos y {aristas.length.toLocaleString('es-ES')} enlaces. Se dibujan hasta {LIMITE_NODOS} documentos y 2.000 enlaces. Elige menos proyectos o tipos, o abre la lista.</p>
            <button class="boton principal" onClick={() => setLista(true)}>Ver como lista</button>
          </div>
        )}
        {!nodos.length && !lista && (
          <Vacio titulo="Nada que dibujar con estos filtros">Activa algún proyecto o tipo de documento a la izquierda.</Vacio>
        )}
        {lista && <ListaGrafo nodos={nodos} aristas={aristas} nombres={nombres} porId={porId} onElegir={(id) => { setFoco(id); setLista(false) }} />}
        {!lista && !demasiados && col && nodos.length > 0 && (
          <Escena nodos={nodos} aristas={aristas} col={col} nombres={nombres} foco={foco} apagados={apagados} onElegir={(id) => { setFoco(id); if (!id) setSoloVecinos(false) }} />
        )}

        {elegido && !lista && (
          <PanelFoco
            nodo={elegido}
            aristas={escena.edges.filter((e) => e.from_document_id === elegido.document_id || e.to_document_id === elegido.document_id)}
            porId={porId}
            nombres={nombres}
            soloVecinos={soloVecinos}
            onSoloVecinos={setSoloVecinos}
            onElegir={setFoco}
            onCerrar={() => { setFoco(null); setSoloVecinos(false) }}
          />
        )}
      </section>
    </div>
  )
}

function PanelFoco({ nodo, aristas, porId, nombres, soloVecinos, onSoloVecinos, onElegir, onCerrar }: {
  nodo: GraphNode; aristas: GraphEdge[]; porId: Map<string, GraphNode>; nombres: Map<string, string>
  soloVecinos: boolean; onSoloVecinos: (v: boolean) => void; onElegir: (id: string) => void; onCerrar: () => void
}) {
  return (
    <aside class="panel-foco" aria-label="Documento elegido">
      <div class="panel-cab">
        <span class="tipo"><Glifo type={nodo.type} size={12} color={colorProyecto(nodo.project_id)} />{NOMBRE_TIPO[nodo.type]} · {nombres.get(nodo.project_id)}</span>
        <button class="boton texto peque" onClick={onCerrar} aria-label="Cerrar"><Icono n="cerrar" size={16} /></button>
      </div>
      <h2 class="panel-titulo">{nodo.title}</h2>
      <div class="panel-acciones">
        <A class="boton principal" href={`/documentos/${nodo.document_id}`}>Abrir documento</A>
        <button class="boton" aria-pressed={soloVecinos} onClick={() => onSoloVecinos(!soloVecinos)}>{soloVecinos ? 'Ver todo' : 'Ver solo sus vecinos'}</button>
      </div>
      <h3 class="seccion-titulo">Conectado con <small>{aristas.length}</small></h3>
      {!aristas.length && <p class="q">Aún no tiene enlaces.</p>}
      <ul class="vecinos">
        {aristas.map((e) => {
          const sale = e.from_document_id === nodo.document_id
          const otro = porId.get(sale ? e.to_document_id : e.from_document_id)
          if (!otro) return null
          return (
            <li>
              <span class="rel"><MuestraEnlace type={e.type} />{sale ? NOMBRE_ENLACE[e.type] : NOMBRE_ENLACE_INVERSO[e.type]}</span>
              <button class="vecino" onClick={() => onElegir(otro.document_id)}>
                <Glifo type={otro.type} size={12} color={colorProyecto(otro.project_id)} />
                <span>{otro.title}{e.cross_project && <em class="otro-proyecto">Otro proyecto: {nombres.get(otro.project_id)}</em>}</span>
              </button>
            </li>
          )
        })}
      </ul>
    </aside>
  )
}

function ListaGrafo({ nodos, aristas, nombres, porId, onElegir }: {
  nodos: GraphNode[]; aristas: GraphEdge[]; nombres: Map<string, string>; porId: Map<string, GraphNode>; onElegir: (id: string) => void
}) {
  const [pagina, setPagina] = useState(1)
  const POR_PAGINA = 60
  const orden = [...nodos].sort((a, b) => (nombres.get(a.project_id) ?? '').localeCompare(nombres.get(b.project_id) ?? '') || b.degree - a.degree)
  const visibles = orden.slice(0, pagina * POR_PAGINA)
  if (!nodos.length) return <Vacio titulo="Nada que listar con estos filtros">Activa algún proyecto o tipo de documento.</Vacio>
  let ultimo = ''
  return (
    <div class="lista-grafo">
      {visibles.map((n) => {
        const cab = n.project_id !== ultimo ? (ultimo = n.project_id, <h2 class="lista-proyecto"><span class="proyecto-punto" style={{ background: colorProyecto(n.project_id) }} />{nombres.get(n.project_id)}</h2>) : null
        const mias = aristas.filter((e) => e.from_document_id === n.document_id || e.to_document_id === n.document_id)
        return (
          <>
            {cab}
            <div class="fila-grafo">
              <div class="fila-doc">
                <Glifo type={n.type} size={13} color={colorProyecto(n.project_id)} />
                <A href={`/documentos/${n.document_id}`}>{n.title}</A>
                <span class="q">{NOMBRE_TIPO[n.type]}</span>
                <button class="boton texto peque" onClick={() => onElegir(n.document_id)}>Ver en el dibujo</button>
              </div>
              {mias.length > 0 && (
                <ul class="rels">
                  {mias.map((e) => {
                    const sale = e.from_document_id === n.document_id
                    const o = porId.get(sale ? e.to_document_id : e.from_document_id)!
                    return <li><MuestraEnlace type={e.type} /><span class="q">{sale ? NOMBRE_ENLACE[e.type] : NOMBRE_ENLACE_INVERSO[e.type]}</span> <A href={`/documentos/${o.document_id}`}>{o.title}</A>{e.cross_project && <em class="otro-proyecto">{nombres.get(o.project_id)}</em>}</li>
                  })}
                </ul>
              )}
            </div>
          </>
        )
      })}
      {visibles.length < orden.length && <button class="boton" onClick={() => setPagina(pagina + 1)}>Ver {Math.min(POR_PAGINA, orden.length - visibles.length)} más (quedan {orden.length - visibles.length})</button>}
    </div>
  )
}