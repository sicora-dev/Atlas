// Proyecto: sus documentos, crear uno nuevo, repositorios vinculados (D15) y quién tiene acceso.
import { useState } from 'preact/hooks'
import { api, type AgentSession, type DocType, type DocumentSummary, type Grant, type Permission, type Project } from '../api'
import { ir } from '../app/ruta'
import {
  A, colorProyecto, Copiar, Esqueleto, Fallo, fecha, Glifo, haceCuanto, Icono, NOMBRE_TIPO, QUE_ES_TIPO, TIPOS, Tostada, useCarga, useTostada, Vacio,
} from '../ui/base'

export function Proyecto({ id }: { id: string }) {
  const [carga, reintentar, poner] = useCarga(() => Promise.all([api.proyecto(id), api.documentos(id)]), [id])
  if (carga.estado === 'cargando') return <div class="pagina"><Esqueleto filas={9} /></div>
  if (carga.estado === 'error') return <div class="pagina"><Fallo error={carga.error} reintentar={reintentar} /></div>
  const [p, docs] = carga.datos
  return <ProyectoListo p={p} docs={docs} onProyecto={(np) => poner([np, docs])} />
}

function ProyectoListo({ p, docs, onProyecto }: { p: Project; docs: DocumentSummary[]; onProyecto: (p: Project) => void }) {
  const [tipo, setTipo] = useState<DocType | null>(null)
  const [nuevo, setNuevo] = useState(false)
  const puedeEscribir = p.my_access === 'owner' || p.my_access === 'write'
  const esTitular = p.my_access === 'owner'
  const orden = [...docs].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updated_at.localeCompare(a.updated_at))
  const visibles = tipo ? orden.filter((d) => d.type === tipo) : orden
  const tiposPresentes = TIPOS.filter((t) => docs.some((d) => d.type === t))

  return (
    <div class="pagina">
      <div class="migas"><A href="/">Inicio</A><span aria-hidden="true">/</span><span>{p.kind === 'personal' ? 'Cerebro personal' : 'Proyecto'}</span></div>
      <header class="cabecera">
        <div>
          <h1 class="titulo-pagina con-punto"><span class="proyecto-punto grande" style={{ background: colorProyecto(p.project_id, p.kind) }} />{p.name}</h1>
          <p class="subtitulo">
            {p.kind === 'personal' ? 'Solo lo ves tú. No se puede compartir.' : esTitular ? 'Lo llevas tú.' : `Lo lleva ${p.owner_name}. ${p.my_access === 'write' ? 'Puedes leer y escribir.' : p.my_access === 'read' ? 'Puedes leer, no editar.' : 'Solo ves los documentos que te han compartido o que son públicos.'}`}
          </p>
        </div>
        {puedeEscribir && !nuevo && <button class="boton principal" onClick={() => setNuevo(true)}><Icono n="mas" size={18} />Nuevo documento</button>}
      </header>

      <div class="dos-columnas">
        <section>
          {nuevo && <NuevoDocumento project_id={p.project_id} onCancelar={() => setNuevo(false)} />}
          {docs.length > 0 && (
            <div class="fichas filtro-tipos" role="group" aria-label="Filtrar por tipo">
              <button class="ficha" aria-pressed={tipo === null} onClick={() => setTipo(null)}>Todos · {docs.length}</button>
              {tiposPresentes.map((t) => (
                <button class="ficha" aria-pressed={tipo === t} onClick={() => setTipo(tipo === t ? null : t)}><Glifo type={t} size={12} />{NOMBRE_TIPO[t]}</button>
              ))}
            </div>
          )}
          {docs.length === 0 ? (
            <Vacio titulo="Este proyecto está vacío" accion={puedeEscribir && !nuevo ? <button class="boton principal" onClick={() => setNuevo(true)}>Escribir el primero</button> : undefined}>
              {puedeEscribir ? 'Escribe lo primero que quieras recordar, o conecta un agente para que lo vaya guardando.' : 'Todavía no hay documentos que puedas ver aquí.'}
            </Vacio>
          ) : (
            <ul class="lista-docs">
              {visibles.map((d) => (
                <li>
                  <A href={`/documentos/${d.document_id}`}>
                    <Glifo type={d.type} size={14} color={colorProyecto(p.project_id, p.kind)} />
                    <span>
                      <span class="t">{d.title}</span>
                      <span class="m">
                        <span>{NOMBRE_TIPO[d.type]}</span>
                        {d.pinned && <span class="distintivo ambar"><Icono n="pin" size={12} />Fijado</span>}
                        {d.is_public && <span class="distintivo">Público</span>}
                        {d.tags.slice(0, 3).map((t) => <span class="etiqueta">{t}</span>)}
                      </span>
                    </span>
                    <span class="d">{haceCuanto(d.updated_at)}</span>
                  </A>
                </li>
              ))}
            </ul>
          )}
          {p.kind === 'personal' && <SesionesAgentes />}
        </section>

        <aside class="columna-lateral">
          {p.kind === 'project' && <Repositorios p={p} esTitular={esTitular} onProyecto={onProyecto} />}
          {p.kind === 'project' && esTitular && <AccesoProyecto p={p} />}
          {p.kind === 'personal' && (
            <section class="bloque-lateral">
              <h2 class="seccion-titulo">Privado</h2>
              <p class="q">Aquí van tus apuntes. Para compartir algo, escríbelo en un proyecto.</p>
            </section>
          )}
        </aside>
      </div>
    </div>
  )
}

function Repositorios({ p, esTitular, onProyecto }: { p: Project; esTitular: boolean; onProyecto: (p: Project) => void }) {
  const [url, setUrl] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  return (
    <section class="bloque-lateral">
      <h2 class="seccion-titulo"><Icono n="repo" size={16} /> Repositorios vinculados</h2>
      <p class="q peque">Cuando un agente trabaja en una de estas carpetas de código, sabe solo que está en {p.name}. Si no hay ninguno, usa tu cerebro personal.</p>
      {p.repositories.length === 0 && <p class="q peque vacio-mini">Ninguno todavía.</p>}
      <ul class="repos">
        {p.repositories.map((r) => (
          <li>
            <code class="mono">{r}</code>
            {esTitular && <button class="boton texto peque solo-icono" onClick={async () => onProyecto(await api.quitarRepositorio(p.project_id, r))} aria-label={`Quitar ${r}`} title="Quitar"><Icono n="cerrar" size={14} /></button>}
          </li>
        ))}
      </ul>
      {esTitular && (
        <form class="form-repo" onSubmit={async (e) => {
          e.preventDefault(); setEnviando(true); setError(null)
          try { onProyecto(await api.vincularRepositorio(p.project_id, url)); setUrl('') } catch (err) { setError((err as Error).message) }
          setEnviando(false)
        }}>
          <label class="oculto-visual" for="repo-url">Dirección del repositorio</label>
          <input id="repo-url" class="entrada mono" value={url} placeholder="git@github.com:equipo/web.git" aria-invalid={!!error} onInput={(e) => setUrl((e.target as HTMLInputElement).value)} />
          <button class="boton" disabled={!url.trim() || enviando} aria-busy={enviando}>Vincular</button>
          {error && <span class="fallo">{error}</span>}
          <span class="ayuda">Para saber la dirección, escribe en la carpeta del código: <code class="mono">git remote get-url origin</code></span>
        </form>
      )}
    </section>
  )
}

export function ListaAccesos({ cargar, dar, quitar, aviso, soloDirectos = false }: {
  cargar: () => Promise<Grant[]>
  dar: (email: string, p: Permission) => Promise<Grant[]>
  quitar: (user_id: string) => Promise<Grant[]>
  aviso: string
  /** En un documento, lo heredado del proyecto se quita desde el proyecto. */
  soloDirectos?: boolean
}) {
  const [carga, reintentar, poner] = useCarga(cargar, [])
  const [email, setEmail] = useState('')
  const [permiso, setPermiso] = useState<Permission>('read')
  const [error, setError] = useState<string | null>(null)
  const [msg, setMsg] = useTostada()
  return (
    <>
      {carga.estado === 'cargando' && <Esqueleto filas={2} />}
      {carga.estado === 'error' && <Fallo error={carga.error} reintentar={reintentar} />}
      {carga.estado === 'listo' && (
        <ul class="accesos">
          {carga.datos.length === 0 && <li class="q peque">Solo tú.</li>}
          {carga.datos.map((g) => (
            <li>
              <span><b>{g.display_name}</b><span class="q peque"> · {g.permission === 'write' ? 'Puede editar' : 'Puede leer'}{soloDirectos && g.via === 'proyecto' ? ' (por el proyecto)' : ''}</span></span>
              {!soloDirectos || g.via === 'directo' ? <button class="boton texto peque" onClick={async () => { poner(await quitar(g.user_id)); setMsg(`${g.display_name} ya no tiene este acceso`) }}>Quitar</button> : null}
            </li>
          ))}
        </ul>
      )}
      <form class="form-acceso" onSubmit={async (e) => {
        e.preventDefault(); setError(null)
        try { poner(await dar(email, permiso)); setMsg('Acceso dado'); setEmail('') } catch (err) { setError((err as Error).message) }
      }}>
        <label class="oculto-visual" for="acc-email">Correo de la persona</label>
        <input id="acc-email" class="entrada" type="email" placeholder="correo@ejemplo.es" value={email} aria-invalid={!!error} onInput={(e) => setEmail((e.target as HTMLInputElement).value)} />
        <label class="oculto-visual" for="acc-permiso">Permiso</label>
        <select id="acc-permiso" class="entrada" value={permiso} onChange={(e) => setPermiso((e.target as HTMLSelectElement).value as Permission)}>
          <option value="read">Puede leer</option>
          <option value="write">Puede editar</option>
        </select>
        <button class="boton" disabled={!email.includes('@')}>Dar acceso</button>
        {error && <span class="fallo">{error}</span>}
        <span class="ayuda">{aviso}</span>
      </form>
      <Tostada msg={msg} />
    </>
  )
}

function AccesoProyecto({ p }: { p: Project }) {
  return (
    <section class="bloque-lateral">
      <h2 class="seccion-titulo">Quién tiene acceso</h2>
      <ListaAccesos
        cargar={() => api.accesosProyecto(p.project_id)}
        dar={(e, pe) => api.darAccesoProyecto(p.project_id, e, pe)}
        quitar={(u) => api.quitarAccesoProyecto(p.project_id, u)}
        aviso="Verá el nombre del proyecto y los documentos que heredan su acceso. Nada de tu cerebro personal."
      />
    </section>
  )
}

function NuevoDocumento({ project_id, onCancelar }: { project_id: string; onCancelar: () => void }) {
  const [type, setType] = useState<DocType>('nota')
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [tags, setTags] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  return (
    <form class="form-doc" onSubmit={async (e) => {
      e.preventDefault(); setEnviando(true); setError(null)
      try {
        const d = await api.crearDocumento(project_id, type, title, body, tags.split(',').map((t) => t.trim()).filter(Boolean))
        ir(`/documentos/${d.document_id}`)
      } catch (err) { setError((err as Error).message); setEnviando(false) }
    }}>
      <fieldset class="elegir-tipo">
        <legend>¿Qué es?</legend>
        {TIPOS.map((t) => (
          <label class={`opcion-tipo${type === t ? ' activa' : ''}`}>
            <input type="radio" name="tipo" value={t} checked={type === t} onChange={() => setType(t)} />
            <Glifo type={t} size={14} />
            <span><b>{NOMBRE_TIPO[t]}</b><small>{QUE_ES_TIPO[t]}</small></span>
          </label>
        ))}
      </fieldset>
      <div class="campo"><label for="nd-t">Título</label><input id="nd-t" class="entrada" value={title} onInput={(e) => setTitle((e.target as HTMLInputElement).value)} aria-invalid={!!error && !title.trim()} /></div>
      <div class="campo"><label for="nd-b">Texto</label><textarea id="nd-b" class="entrada" style={{ minHeight: '160px' }} value={body} onInput={(e) => setBody((e.target as HTMLTextAreaElement).value)} /></div>
      <div class="campo"><label for="nd-e">Etiquetas</label><input id="nd-e" class="entrada" value={tags} placeholder="separadas por comas" onInput={(e) => setTags((e.target as HTMLInputElement).value)} /><span class="ayuda">El tipo no se puede cambiar después.</span></div>
      {error && <p class="fallo">{error}</p>}
      <div class="fila-botones">
        <button class="boton principal" aria-busy={enviando} disabled={enviando}>Guardar</button>
        <button class="boton texto" type="button" onClick={onCancelar}>Cancelar</button>
      </div>
    </form>
  )
}

/** Rastro privado de las sesiones de tus agentes (D16). Plegado y al final: no es lo principal. */
function SesionesAgentes() {
  const [abierto, setAbierto] = useState(false)
  const [carga, reintentar] = useCarga(() => (abierto ? api.sesiones() : Promise.resolve(null)), [abierto])
  return (
    <details class="sesiones" onToggle={(e) => setAbierto((e.target as HTMLDetailsElement).open)}>
      <summary>
        <span class="sesiones-titulo">Sesiones de tus agentes</span>
        <span class="q peque">Lo que les pediste en cada sesión y cómo la cerraron. Solo lo ves tú.</span>
      </summary>
      <div class="sesiones-dentro">
        <p class="q peque">
          Cada vez que un agente trabaja contigo, aquí queda lo que le pediste. No lo ve nadie más, aunque la sesión fuera en un proyecto compartido.
          Al terminar, el agente deja una nota de cierre con su última respuesta. No se guarda lo que marques como privado, ni contraseñas ni claves.
        </p>
        {carga.estado === 'cargando' && <Esqueleto filas={3} />}
        {carga.estado === 'error' && <Fallo error={carga.error} reintentar={reintentar} />}
        {carga.estado === 'listo' && carga.datos && carga.datos.length === 0 && (
          <p class="q peque vacio-mini">Aún no hay sesiones. Cuando conectes un agente, aquí verás lo que le pediste.</p>
        )}
        {carga.estado === 'listo' && carga.datos && carga.datos.length > 0 && (
          <ol class="lista-sesiones">
            {carga.datos.map((s) => (
              <li>
                <div class="sesion-cab">
                  <b>{s.key_name}</b>
                  <span class="q">{nombreCliente(s.client)}</span>
                  <ProyectoSesion s={s} />
                  <span class="q">{fecha(s.started_at)} · {hora(s.started_at)}{s.ended_at ? '' : ' · sin cerrar'}</span>
                  {s.ended_at && s.end_reason && <span class={`cierre-sesion${s.end_reason === 'inactividad' ? ' por-inactividad' : ''}`}>{TEXTO_CIERRE[s.end_reason]}</span>}
                </div>
                <ul class="peticiones">
                  {s.prompts.map((pr) => <Peticion pr={pr} />)}
                </ul>
                {s.episodes.length > 0 && (
                  <div class="sesion-episodios">
                    <span class="q peque">Guardó</span>
                    {s.episodes.map((e) => <A class="enlace-doc" href={`/documentos/${e.document_id}`}><Glifo type={e.type} size={12} color={colorProyecto(e.project_id)} />{e.title}</A>)}
                  </div>
                )}
              </li>
            ))}
          </ol>
        )}
      </div>
    </details>
  )
}

/** Dónde trabajó el agente. Tres casos (CONTRATO-API, B3b): un proyecto que ves, uno que ya no ves (sin nombre ni
 *  enlace: nada de ese proyecto se filtra) o ninguno. */
function ProyectoSesion({ s }: { s: AgentSession }) {
  if (s.project_lost === true) {
    return <span class="con-punto-mini proyecto-perdido"><span class="proyecto-punto hueco" aria-hidden="true" />Un proyecto al que ya no tienes acceso</span>
  }
  if (s.project_id && s.project_name) {
    return <span class="con-punto-mini"><span class="proyecto-punto" style={{ background: colorProyecto(s.project_id) }} />{s.project_name}</span>
  }
  return <span class="q">Sin proyecto</span>
}

/** Por qué se cerró la sesión (CONTRATO-API, ronda B4). Abierta: se queda el «sin cerrar» de la cabecera. */
const TEXTO_CIERRE = { cliente: 'Cerrada', inactividad: 'Cerrada por inactividad (4 horas sin uso)' } as const

/** Nota de cierre que mandan el gancho de Claude Code y el plugin de Hermes («Sesión de … cerrada»). */
const ES_CIERRE = /^Sesión de .+ cerrada\b/
const CABECERA_RESPUESTA = /^Última respuesta del agente:\s*/

/** Una entrada del rastro. Las largas (la nota de cierre con la última respuesta, el resultado de un subagente)
 *  se pliegan: se ve la primera línea y el resto se abre a petición, como la sección entera. */
function Peticion({ pr }: { pr: { at: string; text: string } }) {
  const [primera = '', ...resto] = pr.text.trim().split('\n')
  const cuerpo = resto.join('\n').trim()
  const cierre = ES_CIERRE.test(primera)
  const esRespuesta = CABECERA_RESPUESTA.test(cuerpo)
  const larga = !cuerpo && primera.length > 220
  return (
    <li class={cierre ? 'cierre' : undefined}>
      <span class="q hora">{hora(pr.at)}</span>
      {cuerpo || larga ? (
        <details class="peticion-larga">
          <summary>
            <span class="primera">{primera}</span>
            <span class="ver-resto al-plegar">{esRespuesta ? 'Ver la última respuesta del agente' : larga ? 'Ver entero' : 'Ver el resto'}</span>
            <span class="ver-resto al-abrir">Plegar</span>
          </summary>
          {cuerpo && <p class="peticion-resto">{cuerpo.replace(CABECERA_RESPUESTA, '')}</p>}
        </details>
      ) : <span>{primera}</span>}
    </li>
  )
}

/** El agente dice quién es al empezar: se traduce si es uno de los dos conocidos y, si no, se enseña tal cual. */
const nombreCliente = (c: string) => (c === 'claude_code' || c === 'claude-code' ? 'Claude Code' : c === 'hermes' ? 'Hermes' : c)
const hora = (iso: string) => new Date(iso).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })

export { Copiar }
