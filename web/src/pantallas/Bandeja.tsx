// Bandeja de propuestas: lo que tus agentes creen haber aprendido a partir de episodios.
// Una persona lo confirma, lo edita o lo descarta. Al confirmar nace un documento que «se basa en» esos episodios.
import { useState } from 'preact/hooks'
import { api, type Proposal } from '../api'
import { A, colorProyecto, Esqueleto, Fallo, Glifo, haceCuanto, NOMBRE_TIPO, QUE_ES_TIPO, Tostada, useCarga, useTostada, Vacio } from '../ui/base'

export function Bandeja({ onCambio }: { onCambio: (n: number) => void }) {
  const [carga, reintentar, poner] = useCarga(() => api.propuestas(), [])
  const [msg, setMsg] = useTostada()
  const quitar = (id: string, m: string) => {
    if (carga.estado !== 'listo') return
    const resto = carga.datos.filter((p) => p.proposal_id !== id)
    poner(resto); onCambio(resto.length); setMsg(m)
  }
  return (
    <div class="pagina estrecha">
      <header class="cabecera">
        <div>
          <h1 class="titulo-pagina">Propuestas</h1>
          <p class="subtitulo">Tus agentes proponen lo que creen haber aprendido. Nada entra en Atlas hasta que lo confirmas.</p>
        </div>
      </header>
      {carga.estado === 'cargando' && <Esqueleto filas={8} />}
      {carga.estado === 'error' && <Fallo error={carga.error} reintentar={reintentar} />}
      {carga.estado === 'listo' && carga.datos.length === 0 && (
        <Vacio titulo="No hay nada pendiente">Cuando un agente conectado proponga algo a partir de lo que ha pasado, lo verás aquí.</Vacio>
      )}
      {carga.estado === 'listo' && carga.datos.map((p) => <PropuestaFila p={p} onHecho={quitar} />)}
      <Tostada msg={msg} />
    </div>
  )
}

function PropuestaFila({ p, onHecho }: { p: Proposal; onHecho: (id: string, msg: string) => void }) {
  const [editando, setEditando] = useState(false)
  const [title, setTitle] = useState(p.title)
  const [body, setBody] = useState(p.body)
  const [ocupado, setOcupado] = useState<null | 'confirmar' | 'descartar'>(null)
  const [error, setError] = useState<string | null>(null)
  const color = colorProyecto(p.project_id)
  const confirmar = async () => {
    setOcupado('confirmar'); setError(null)
    try { await api.confirmarPropuesta(p.proposal_id, editando ? { title, body } : undefined); onHecho(p.proposal_id, 'Guardado en Atlas') }
    catch (e) { setError((e as Error).message); setOcupado(null) }
  }
  return (
    <article class="propuesta">
      <div class="propuesta-cab">
        <span class="tipo-grande"><Glifo type={p.type} size={14} color={color} />{NOMBRE_TIPO[p.type]}<span class="q peque"> · {QUE_ES_TIPO[p.type]}</span></span>
        <span class="q peque"><span class="proyecto-punto" style={{ background: color }} /> {p.project_name} · {p.proposed_by} · {haceCuanto(p.created_at).toLowerCase()}</span>
      </div>
      {editando ? (
        <div class="editor">
          <div class="campo"><label for={`t-${p.proposal_id}`}>Título</label><input id={`t-${p.proposal_id}`} class="entrada titulo-entrada" value={title} onInput={(e) => setTitle((e.target as HTMLInputElement).value)} /></div>
          <div class="campo"><label for={`b-${p.proposal_id}`}>Texto</label><textarea id={`b-${p.proposal_id}`} class="entrada" style={{ minHeight: '140px' }} value={body} onInput={(e) => setBody((e.target as HTMLTextAreaElement).value)} /></div>
        </div>
      ) : (
        <>
          <h2 class="propuesta-titulo">{p.title}</h2>
          <div class="prosa">{p.body.split('\n').map((l) => <p>{l}</p>)}</div>
        </>
      )}
      <div class="fuentes">
        <span class="q peque">Sale de</span>
        {p.sources.map((s) => <A class="enlace-doc" href={`/documentos/${s.document_id}`}><Glifo type={s.type} size={12} color={color} />{s.title}</A>)}
      </div>
      {error && <p class="fallo">{error}</p>}
      <div class="fila-botones">
        <button class="boton principal" onClick={confirmar} disabled={!!ocupado} aria-busy={ocupado === 'confirmar'}>{editando ? 'Guardar y confirmar' : 'Confirmar'}</button>
        {!editando && <button class="boton" onClick={() => setEditando(true)} disabled={!!ocupado}>Editar antes</button>}
        {editando && <button class="boton texto" onClick={() => { setEditando(false); setTitle(p.title); setBody(p.body) }}>Cancelar edición</button>}
        <button class="boton texto" disabled={!!ocupado} aria-busy={ocupado === 'descartar'} onClick={async () => { setOcupado('descartar'); await api.descartarPropuesta(p.proposal_id); onHecho(p.proposal_id, 'Descartada') }}>Descartar</button>
      </div>
    </article>
  )
}