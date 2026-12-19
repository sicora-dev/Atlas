// Conectar agentes: claves con nombre, proyectos y permiso; la clave se ve una sola vez;
// revocar; y el kit de cada agente tal cual lo da el servidor (GET /api/kit/:cliente, D15.4: hoy, cuatro pasos).
// Ningún bloque para copiar se escribe en la web: si el servidor cambia el kit, la pantalla cambia sola.
import { useState } from 'preact/hooks'
import { api, type AgentClient, type McpKey, type NewMcpKey, type Permission, type Project } from '../api'
import { colorProyecto, Copiar, Esqueleto, Fallo, haceCuanto, Marca, useCarga, Vacio } from '../ui/base'

export function Agentes() {
  const [carga, reintentar, poner] = useCarga(() => Promise.all([api.claves(), api.proyectos()]), [])
  const [nueva, setNueva] = useState<NewMcpKey | null>(null)
  const [creando, setCreando] = useState(false)
  return (
    <div class="pagina agentes">
      <header class="cabecera">
        <div>
          <h1 class="titulo-pagina">Conectar agentes</h1>
          <p class="subtitulo">Tus agentes, como Hermes o Claude Code, leen y guardan en Atlas con una clave. Se conectan por <b>MCP</b>, el enchufe estándar que usan los agentes de IA para hablar con servicios como este.</p>
        </div>
      </header>

      <div class="dir-mcp">
        <span class="q peque">Dirección de Atlas</span>
        <code class="mono">{api.direccionMcp()}</code>
        <Copiar texto={api.direccionMcp()} />
      </div>

      {nueva && (
        <section class="clave-nueva" role="status">
          <h2 class="seccion-titulo">Tu clave «{nueva.key.name}»</h2>
          <p><b>Cópiala ahora: no la volverás a ver.</b> Si la pierdes, crea otra y revoca esta.</p>
          <div class="secreto"><code class="mono">{nueva.secret}</code><Copiar texto={nueva.secret} rotulo="Copiar clave" /></div>
          <p class="q peque">Guárdala solo en tu equipo. No la pegues en archivos que compartas, como AGENTS.md o CLAUDE.md.</p>
          <button class="boton peque" onClick={() => setNueva(null)}>Ya la he guardado</button>
        </section>
      )}

      <div class="dos-columnas agentes-rejilla">
        <section>
          <div class="bloque-cab">
            <h2 class="seccion-titulo">Tus claves</h2>
            {!creando && <button class="boton principal" onClick={() => { setCreando(true); setNueva(null) }}>Crear una clave</button>}
          </div>
          {creando && carga.estado === 'listo' && (
            <NuevaClave proyectos={carga.datos[1]} onCancelar={() => setCreando(false)} onCreada={(n) => {
              setNueva(n); setCreando(false)
              poner([[n.key, ...carga.datos[0]], carga.datos[1]])
            }} />
          )}
          {carga.estado === 'cargando' && <Esqueleto filas={4} />}
          {carga.estado === 'error' && <Fallo error={carga.error} reintentar={reintentar} />}
          {carga.estado === 'listo' && carga.datos[0].length === 0 && !creando && (
            <Vacio titulo="Aún no has conectado ningún agente">Crea una clave para cada agente: así puedes quitarle el acceso a uno sin tocar los demás.</Vacio>
          )}
          {carga.estado === 'listo' && carga.datos[0].length > 0 && (
            <ul class="claves">
              {carga.datos[0].map((k) => <FilaClave k={k} proyectos={carga.datos[1]} onRevocada={(nk) => poner([carga.datos[0].map((x) => (x.key_id === nk.key_id ? nk : x)), carga.datos[1]])} />)}
            </ul>
          )}
        </section>
        <Kit />
      </div>
    </div>
  )
}

function FilaClave({ k, proyectos, onRevocada }: { k: McpKey; proyectos: Project[]; onRevocada: (k: McpKey) => void }) {
  const [seguro, setSeguro] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const nombres = k.project_ids.map((id) => proyectos.find((p) => p.project_id === id)).filter((p): p is Project => !!p)
  const revocada = !!k.revoked_at
  const estado = revocada ? { t: 'Revocada', c: 'peligro' } : !k.last_used_at ? { t: 'Sin usar todavía', c: '' } : { t: `Usada ${haceCuanto(k.last_used_at).toLowerCase()}`, c: 'bien' }
  return (
    <li class={`clave${revocada ? ' revocada' : ''}`}>
      <div class="clave-cab">
        <b>{k.name}</b>
        <span class={`distintivo ${estado.c}`}>{estado.t}</span>
      </div>
      <div class="m">
        <span>{k.permission === 'write' ? 'Lee y escribe' : 'Solo lee'}</span>
        {nombres.map((p) => <span class="con-punto-mini"><span class="proyecto-punto" style={{ background: colorProyecto(p.project_id, p.kind) }} />{p.name}</span>)}
        <span>Creada {haceCuanto(k.created_at).toLowerCase()}</span>
      </div>
      {!revocada && (seguro ? (
        <div class="fila-botones confirmar-revocar">
          <span class="peque">El agente que la use dejará de entrar al momento.</span>
          <button class="boton peligro peque" aria-busy={enviando} disabled={enviando} onClick={async () => {
            setEnviando(true); setError(null)
            try { onRevocada(await api.revocarClave(k.key_id)) } catch (err) { setError((err as Error).message); setEnviando(false) }
          }}>Sí, revocar</button>
          <button class="boton texto peque" onClick={() => setSeguro(false)}>No</button>
        </div>
      ) : <button class="boton texto peque" onClick={() => setSeguro(true)}>Revocar</button>)}
      {error && <p class="fallo" role="alert">{error}</p>}
    </li>
  )
}

function NuevaClave({ proyectos, onCancelar, onCreada }: { proyectos: Project[]; onCancelar: () => void; onCreada: (n: NewMcpKey) => void }) {
  const [nombre, setNombre] = useState('')
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [permiso, setPermiso] = useState<Permission>('write')
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  return (
    <form class="form-clave" onSubmit={async (e) => {
      e.preventDefault(); setEnviando(true); setError(null)
      try { onCreada(await api.crearClave(nombre, [...sel], permiso)) } catch (err) { setError((err as Error).message); setEnviando(false) }
    }}>
      <div class="campo"><label for="k-n">Nombre</label><input id="k-n" class="entrada" value={nombre} placeholder="Por ejemplo, Hermes del portátil" onInput={(e) => setNombre((e.target as HTMLInputElement).value)} /></div>
      <fieldset class="campo">
        <legend class="rotulo">Qué proyectos puede usar</legend>
        <div class="fichas">
          {proyectos.map((p) => (
            <button type="button" class="ficha" aria-pressed={sel.has(p.project_id)} onClick={() => { const n = new Set(sel); n.has(p.project_id) ? n.delete(p.project_id) : n.add(p.project_id); setSel(n) }}>
              <Marca si={sel.has(p.project_id)} /><span class="proyecto-punto" style={{ background: colorProyecto(p.project_id, p.kind) }} />{p.name}
            </button>
          ))}
        </div>
        <span class="ayuda">Nunca podrá más que tú: si solo puedes leer un proyecto, la clave tampoco escribirá en él.</span>
      </fieldset>
      <fieldset class="campo">
        <legend class="rotulo">Qué puede hacer</legend>
        <label class="radio"><input type="radio" name="perm" checked={permiso === 'read'} onChange={() => setPermiso('read')} /> Solo leer</label>
        <label class="radio"><input type="radio" name="perm" checked={permiso === 'write'} onChange={() => setPermiso('write')} /> Leer y escribir</label>
      </fieldset>
      {error && <p class="fallo">{error}</p>}
      <div class="fila-botones">
        <button class="boton principal" aria-busy={enviando} disabled={enviando}>Crear clave</button>
        <button class="boton texto" type="button" onClick={onCancelar}>Cancelar</button>
      </div>
    </form>
  )
}

function Kit() {
  const [cliente, setCliente] = useState<AgentClient>('hermes')
  const [carga, reintentar] = useCarga(() => api.kitConexion(cliente), [cliente])
  return (
    <section class="kit">
      <h2 class="seccion-titulo">Cómo conectarlo</h2>
      <div class="interruptor-vista" role="tablist" aria-label="Agente">
        <button role="tab" class="ficha" aria-selected={cliente === 'hermes'} aria-pressed={cliente === 'hermes'} onClick={() => setCliente('hermes')}>Hermes</button>
        <button role="tab" class="ficha" aria-selected={cliente === 'claude_code'} aria-pressed={cliente === 'claude_code'} onClick={() => setCliente('claude_code')}>Claude Code</button>
      </div>
      {carga.estado === 'cargando' && <Esqueleto filas={6} />}
      {carga.estado === 'error' && <Fallo error={carga.error} reintentar={reintentar} />}
      {carga.estado === 'listo' && (
        <ol class="pasos">
          {carga.datos.map((p, i) => (
            <li>
              <span class="num" aria-hidden="true">{i + 1}</span>
              <div>
                <h3>{p.title}</h3>
                <p class="q">{p.explanation}</p>
                <div class="bloque-codigo">
                  <div class="bloque-codigo-cab">
                    {p.where ? <span class="peque donde">Dónde: <code class="mono">{p.where}</code></span> : <span />}
                    <Copiar texto={p.code} />
                  </div>
                  <pre class="mono">{p.code}</pre>
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}