// Documento: leer y editar; tipo, etiquetas, enlaces, «se basa en», fijar, publicar,
// compartir con una persona y conexiones sugeridas con su motivo.
import { useEffect, useState } from 'preact/hooks'
import { api, ApiError, type Document, type DocLink, type LinkType, type SearchResult } from '../api'
import {
  A, colorProyecto, Esqueleto, Fallo, fecha, Glifo, haceCuanto, Icono, MuestraEnlace, NOMBRE_ENLACE, NOMBRE_ENLACE_INVERSO,
  NOMBRE_TIPO, QUE_ES_TIPO, Tostada, useCarga, useTostada, ENLACES,
} from '../ui/base'
import { ListaAccesos } from './Proyecto'

export function Documento({ id }: { id: string }) {
  const [carga, reintentar, poner] = useCarga(() => api.documento(id), [id])
  useEffect(() => { api.marcarUso(id).catch(() => {}) }, [id]) // abrirlo cuenta como uso propio
  if (carga.estado === 'cargando') return <div class="pagina"><Esqueleto filas={10} /></div>
  if (carga.estado === 'error') return <div class="pagina"><Fallo error={carga.error} reintentar={reintentar} /></div>
  return <DocumentoListo d={carga.datos} poner={poner} recargar={reintentar} />
}

function DocumentoListo({ d, poner, recargar }: { d: Document; poner: (d: Document) => void; recargar: () => void }) {
  const [editando, setEditando] = useState(false)
  const [msg, setMsg] = useTostada()
  const color = colorProyecto(d.project_id, d.project_kind)
  const agrupados = ENLACES.map((t) => [t, d.links.filter((l) => l.type === t && !(t === 'se_basa_en' && l.direction === 'out'))] as const).filter(([, ls]) => ls.length)

  return (
    <div class="pagina documento">
      <div class="migas">
        <A href="/">Inicio</A><span aria-hidden="true">/</span>
        <A href={`/proyectos/${d.project_id}`}><span class="proyecto-punto" style={{ background: color }} /> {d.project_name}</A>
      </div>

      <div class="doc-rejilla">
        <article class="doc-cuerpo">
          <div class="doc-tipo">
            <span class="tipo-grande"><Glifo type={d.type} size={16} color={color} />{NOMBRE_TIPO[d.type]}</span>
            <span class="q peque">{QUE_ES_TIPO[d.type]}</span>
            {d.pinned && <span class="distintivo ambar"><Icono n="pin" size={12} />Fijado</span>}
            {d.is_public && <span class="distintivo">Público para todas las cuentas</span>}
            {!d.can_write && <span class="distintivo">Solo lectura</span>}
          </div>

          {editando
            ? <Editor d={d} onGuardado={(nd) => { poner(nd); setEditando(false); setMsg('Guardado') }} onCancelar={() => setEditando(false)} recargar={recargar} />
            : (
              <>
                <h1 class="doc-titulo">{d.title}</h1>
                <p class="doc-meta">{d.author_name} · creado el {fecha(d.created_at)} · cambiado {haceCuanto(d.updated_at).toLowerCase()}</p>
                {d.tags.length > 0 && <div class="doc-etiquetas">{d.tags.map((t) => <A class="etiqueta" href={`/buscar?q=${encodeURIComponent(t)}`}>{t}</A>)}</div>}
                <div class="prosa">{d.body.split(/\n{2,}/).map((p) => <p>{p.split('\n').flatMap((l, i) => (i ? [<br />, l] : [l]))}</p>)}</div>
                {(d.can_write || d.is_owner) && (
                  <div class="fila-botones doc-acciones">
                    {d.can_write && <button class="boton" onClick={() => setEditando(true)}>Editar</button>}
                    {d.is_owner && <BotonFijar d={d} poner={poner} avisar={setMsg} />}
                  </div>
                )}
              </>
            )}

          {d.sources.length > 0 && (
            <section class="bloque-doc">
              <h2 class="seccion-titulo">Se basa en</h2>
              <p class="q peque">Los episodios de los que sale. Si cambian, este documento no se reescribe solo.</p>
              <ul class="enlaces-doc">
                {d.sources.map((s) => <li><A class="enlace-doc" href={`/documentos/${s.document_id}`}><Glifo type={s.type} size={12} color={colorProyecto(s.project_id)} />{s.title}</A></li>)}
              </ul>
            </section>
          )}
        </article>

        <aside class="doc-lateral">
          <section class="bloque-lateral">
            <h2 class="seccion-titulo">Conexiones <small>{d.links.length}</small></h2>
            {agrupados.length === 0 && <p class="q peque">Aún no está conectado con nada.</p>}
            {agrupados.map(([t, ls]) => <GrupoEnlaces t={t} ls={ls} d={d} poner={poner} />)}
            {d.can_write && <NuevoEnlace d={d} poner={poner} />}
          </section>

          <Sugerencias d={d} poner={poner} avisar={setMsg} />

          {d.is_owner && d.project_kind === 'project' && (
            <section class="bloque-lateral">
              <h2 class="seccion-titulo">Quién lo ve</h2>
              <Interruptor
                rotulo="Mismo acceso que el proyecto" ayuda="Quien tenga acceso al proyecto también lo verá."
                activo={d.inherits_project} cambiar={async (v) => poner(await api.heredarProyecto(d.document_id, v))}
              />
              <Interruptor
                rotulo="Publicar para todas las cuentas" ayuda="Lo podrá leer cualquier persona con cuenta en Atlas. Nadie sin cuenta."
                activo={d.is_public} cambiar={async (v) => { poner(await api.publicar(d.document_id, v)); setMsg(v ? 'Publicado para todas las cuentas' : 'Ya no es público') }}
              />
              <h3 class="sub-lateral">Compartir con una persona</h3>
              <ListaAccesos
                cargar={() => api.accesosDocumento(d.document_id)}
                dar={(e, p) => api.darAccesoDocumento(d.document_id, e, p)}
                quitar={(u) => api.quitarAccesoDocumento(d.document_id, u)}
                soloDirectos
                aviso={`Verá este documento y el nombre del proyecto «${d.project_name}». Nada más.`}
              />
            </section>
          )}
          {d.is_owner && d.project_kind === 'personal' && (
            <section class="bloque-lateral">
              <p class="q peque">Está en tu cerebro personal: no se puede compartir. Para compartirlo, escríbelo en un proyecto.</p>
            </section>
          )}
        </aside>
      </div>
      <Tostada msg={msg} />
    </div>
  )
}

function GrupoEnlaces({ t, ls, d, poner }: { t: LinkType; ls: DocLink[]; d: Document; poner: (d: Document) => void }) {
  return (
    <div class="grupo-enlaces">
      {ls.map((l) => (
        <div class="enlace-fila">
          <span class="rel"><MuestraEnlace type={t} />{l.direction === 'out' ? NOMBRE_ENLACE[t] : NOMBRE_ENLACE_INVERSO[t]}</span>
          <div class="enlace-dest">
            <A class="enlace-doc" href={`/documentos/${l.other.document_id}`}>
              <Glifo type={l.other.type} size={12} color={colorProyecto(l.other.project_id)} />
              <span>{l.other.title}{l.other.project_id !== d.project_id && <em class="otro-proyecto">Otro proyecto: {l.other.project_name}</em>}</span>
            </A>
            {d.can_write && l.direction === 'out' && t !== 'se_basa_en' && (
              <button class="boton texto peque quitar" aria-label="Quitar enlace" title="Quitar enlace" onClick={async () => poner(await api.quitarEnlace(l.from_document_id, l.to_document_id, t))}><Icono n="cerrar" size={14} /></button>
            )}
          </div>
        </div>
      ))}
    </div>
  )
}

function NuevoEnlace({ d, poner }: { d: Document; poner: (d: Document) => void }) {
  const [abierto, setAbierto] = useState(false)
  const [tipo, setTipo] = useState<LinkType>('relaciona')
  const [q, setQ] = useState('')
  const [res, setRes] = useState<SearchResult[]>([])
  useEffect(() => {
    if (q.trim().length < 3) { setRes([]); return }
    const t = setTimeout(() => api.buscar(q, {}).then((r) => setRes(r.filter((x) => x.document.document_id !== d.document_id).slice(0, 5)), () => setRes([])), 250)
    return () => clearTimeout(t)
  }, [q])
  if (!abierto) return <button class="boton peque" onClick={() => setAbierto(true)}><Icono n="mas" size={14} />Enlazar con otro documento</button>
  return (
    <div class="nuevo-enlace">
      <div class="campo">
        <label for="ne-t">Este documento…</label>
        <select id="ne-t" class="entrada" value={tipo} onChange={(e) => setTipo((e.target as HTMLSelectElement).value as LinkType)}>
          {ENLACES.filter((t) => t !== 'se_basa_en').map((t) => <option value={t}>{NOMBRE_ENLACE[t].toLowerCase()}…</option>)}
        </select>
      </div>
      <div class="campo">
        <label for="ne-q">…este otro</label>
        <input id="ne-q" class="entrada" placeholder="Escribe parte del título" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
      </div>
      {res.length > 0 && (
        <ul class="resultados-mini">
          {res.map((r) => (
            <li><button class="vecino" onClick={async () => { poner(await api.crearEnlace(d.document_id, r.document.document_id, tipo)); setAbierto(false); setQ('') }}>
              <Glifo type={r.document.type} size={12} color={colorProyecto(r.document.project_id)} /><span>{r.document.title}<em class="otro-proyecto">{r.document.project_name}</em></span>
            </button></li>
          ))}
        </ul>
      )}
      <button class="boton texto peque" onClick={() => setAbierto(false)}>Cancelar</button>
    </div>
  )
}

/** Fijar es de orden, no de permisos: va junto a «Editar». Solo el titular. */
function BotonFijar({ d, poner, avisar }: { d: Document; poner: (d: Document) => void; avisar: (m: string) => void }) {
  const [ocupado, setOcupado] = useState(false)
  return (
    <button
      class="boton" aria-pressed={d.pinned} aria-busy={ocupado} disabled={ocupado}
      title={d.pinned ? 'Deja de salir siempre primero' : 'Sale siempre primero en tus búsquedas y en las de tus agentes'}
      onClick={async () => {
        setOcupado(true)
        try { const n = await api.fijar(d.document_id, !d.pinned); poner(n); avisar(n.pinned ? 'Fijado arriba' : 'Ya no está fijado') } finally { setOcupado(false) }
      }}
    >
      <Icono n="pin" size={16} />{d.pinned ? 'Quitar de arriba' : 'Fijar arriba'}
    </button>
  )
}

function Sugerencias({ d, poner, avisar }: { d: Document; poner: (d: Document) => void; avisar: (m: string) => void }) {
  const [carga, reintentar, ponerSug] = useCarga(() => api.sugerencias(d.document_id), [d.document_id])
  const [todas, setTodas] = useState(false)
  const lista = carga.estado === 'listo' ? carga.datos : []
  const visibles = todas ? lista : lista.slice(0, 1)
  return (
    <section class="bloque-lateral sugerencias">
      <h2 class="seccion-titulo">Puede que tenga que ver con…</h2>
      <p class="q peque">Documentos de otros proyectos que se parecen. No se guardan hasta que los confirmas.</p>
      {carga.estado === 'cargando' && <Esqueleto filas={2} />}
      {carga.estado === 'error' && <Fallo error={carga.error} reintentar={reintentar} />}
      {carga.estado === 'listo' && carga.datos.length === 0 && <p class="q peque vacio-mini">Ahora mismo no vemos ninguno.</p>}
      {carga.estado === 'listo' && visibles.map((s) => (
        <div class="sugerencia">
          <A class="enlace-doc" href={`/documentos/${s.document.document_id}`}>
            <Glifo type={s.document.type} size={12} color={colorProyecto(s.document.project_id)} />
            <span>{s.document.title}<em class="otro-proyecto">{s.document.project_name}</em></span>
          </A>
          <p class="motivo">{s.reason}</p>
          {d.can_write && (
            <div class="fila-botones">
              <button class="boton peque" onClick={async () => {
                poner(await api.confirmarSugerencia(d.document_id, s.document.document_id))
                ponerSug(lista.filter((x) => x.document.document_id !== s.document.document_id))
                avisar('Conexión guardada')
              }}>Sí, están relacionados</button>
            </div>
          )}
        </div>
      ))}
      {carga.estado === 'listo' && lista.length > 1 && !todas && (
        <button class="boton texto peque ver-mas" onClick={() => setTodas(true)}>Ver {lista.length - 1} más</button>
      )}
    </section>
  )
}

function Interruptor({ rotulo, ayuda, activo, cambiar }: { rotulo: string; ayuda: string; activo: boolean; cambiar: (v: boolean) => Promise<void> }) {
  const [ocupado, setOcupado] = useState(false)
  return (
    <div class="interruptor-fila">
      <label class="interruptor">
        <input type="checkbox" checked={activo} disabled={ocupado} onChange={async (e) => { setOcupado(true); try { await cambiar((e.target as HTMLInputElement).checked) } finally { setOcupado(false) } }} />
        <span><b>{rotulo}</b></span>
      </label>
      <p class="q peque">{ayuda}</p>
    </div>
  )
}

function Editor({ d, onGuardado, onCancelar, recargar }: { d: Document; onGuardado: (d: Document) => void; onCancelar: () => void; recargar: () => void }) {
  const [title, setTitle] = useState(d.title)
  const [body, setBody] = useState(d.body)
  const [tags, setTags] = useState(d.tags.join(', '))
  const [error, setError] = useState<ApiError | null>(null)
  const [enviando, setEnviando] = useState(false)
  return (
    <form class="editor" onSubmit={async (e) => {
      e.preventDefault(); setEnviando(true); setError(null)
      try { onGuardado(await api.guardarDocumento(d.document_id, d.revision_id, { title, body, tags: tags.split(',').map((t) => t.trim()).filter(Boolean) })) }
      catch (err) { setError(err instanceof ApiError ? err : new ApiError('NETWORK', 'No se ha podido guardar.')); setEnviando(false) }
    }}>
      {error?.code === 'CONFLICT' && (
        <div class="aviso-linea peligro" role="alert">
          <span><b>Alguien lo ha cambiado mientras lo editabas.</b> Copia tu texto, recarga y vuelve a pegarlo.</span>
          <button class="boton peque" type="button" onClick={recargar}>Recargar</button>
        </div>
      )}
      {error && error.code !== 'CONFLICT' && <div class="aviso-linea peligro" role="alert">No se ha podido guardar. Tu texto sigue aquí; prueba otra vez.</div>}
      <div class="campo"><label for="ed-t">Título</label><input id="ed-t" class="entrada titulo-entrada" value={title} onInput={(e) => setTitle((e.target as HTMLInputElement).value)} /></div>
      <div class="campo"><label for="ed-b">Texto</label><textarea id="ed-b" class="entrada" value={body} onInput={(e) => setBody((e.target as HTMLTextAreaElement).value)} /></div>
      <div class="campo"><label for="ed-e">Etiquetas</label><input id="ed-e" class="entrada" value={tags} onInput={(e) => setTags((e.target as HTMLInputElement).value)} /><span class="ayuda">Separadas por comas. El tipo ({NOMBRE_TIPO[d.type].toLowerCase()}) y el proyecto no se cambian.</span></div>
      <div class="fila-botones">
        <button class="boton principal" aria-busy={enviando} disabled={enviando}>Guardar</button>
        <button class="boton texto" type="button" onClick={onCancelar}>Cancelar</button>
      </div>
    </form>
  )
}