// Inicio: una búsqueda arriba, tu cerebro personal, tus proyectos y lo que te han compartido.
import { useState } from 'preact/hooks'
import { api, type Project, type User } from '../api'
import { ir } from '../app/ruta'
import { A, colorProyecto, Esqueleto, Fallo, haceCuanto, Icono, useCarga } from '../ui/base'

export function Inicio({ yo }: { yo: User | null }) {
  const [carga, reintentar] = useCarga(() => Promise.all([api.proyectos(), api.propuestas()]), [])
  const [q, setQ] = useState('')
  return (
    <div class="pagina inicio">
      <form class="busqueda-inicio" role="search" onSubmit={(e) => { e.preventDefault(); ir(`/buscar?q=${encodeURIComponent(q)}`) }}>
        <label class="oculto-visual" for="q-inicio">Buscar en Atlas</label>
        <Icono n="buscar" />
        <input id="q-inicio" class="entrada grande" placeholder="¿Qué quieres recordar?" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
        <button class="boton principal" type="submit">Buscar</button>
      </form>

      {carga.estado === 'cargando' && <Esqueleto filas={8} />}
      {carga.estado === 'error' && <Fallo error={carga.error} reintentar={reintentar} />}
      {carga.estado === 'listo' && <InicioListo proyectos={carga.datos[0]} pendientes={carga.datos[1].length} yo={yo} />}
    </div>
  )
}

function InicioListo({ proyectos, pendientes, yo }: { proyectos: Project[]; pendientes: number; yo: User | null }) {
  const personal = proyectos.find((p) => p.kind === 'personal')
  const propios = proyectos.filter((p) => p.kind === 'project' && p.my_access === 'owner')
  const compartidos = proyectos.filter((p) => p.my_access !== 'owner')
  const [creando, setCreando] = useState(false)

  return (
    <>
      {pendientes > 0 && (
        <A class="aviso-linea ambar enlace-aviso" href="/bandeja">
          <Icono n="bandeja" />
          <span><b>Tus agentes proponen {pendientes} {pendientes === 1 ? 'cosa aprendida' : 'cosas aprendidas'}.</b> Revísalas para que pasen a Atlas.</span>
          <Icono n="flecha" />
        </A>
      )}

      {personal && (
        <A class="mi-cerebro" href={`/proyectos/${personal.project_id}`}>
          <div>
            <h1 class="titulo-pagina">{personal.name}</h1>
            <p class="subtitulo">Tu cerebro personal. Solo lo ves tú{yo ? `, ${yo.display_name.split(' ')[0]}` : ''}: no se puede compartir.</p>
          </div>
          <div class="mi-cerebro-dato">
            <b>{personal.visible_count}</b>
            <span>{personal.updated_at ? <>documentos · cambiado {haceCuanto(personal.updated_at).toLowerCase()}</> : 'documentos · aún vacío'}</span>
          </div>
        </A>
      )}

      <section class="bloque">
        <div class="bloque-cab">
          <h2 class="seccion-titulo">Tus proyectos</h2>
          {!creando && <button class="boton peque" onClick={() => setCreando(true)}><Icono n="mas" size={16} />Nuevo proyecto</button>}
        </div>
        {creando && <NuevoProyecto onCancelar={() => setCreando(false)} />}
        {propios.length === 0 && !creando && <p class="q">Aún no tienes proyectos. Un proyecto guarda lo que se sabe de un trabajo y puedes compartirlo con otras personas.</p>}
        <ul class="lista-proyectos">{propios.map((p) => <FilaProyecto p={p} />)}</ul>
      </section>

      <section class="bloque">
        <h2 class="seccion-titulo">Compartidos contigo</h2>
        {compartidos.length === 0
          ? <p class="q">Nadie te ha compartido nada todavía. Cuando lo hagan, aparecerá aquí.</p>
          : <ul class="lista-proyectos">{compartidos.map((p) => <FilaProyecto p={p} />)}</ul>}
      </section>
    </>
  )
}

function FilaProyecto({ p }: { p: Project }) {
  const permiso = p.my_access === 'owner' ? null : p.my_access === 'write' ? 'Puedes editar' : p.my_access === 'read' ? 'Solo lectura' : 'Solo lo compartido contigo'
  return (
    <li>
      <A href={`/proyectos/${p.project_id}`}>
        <span class="proyecto-punto grande" style={{ background: colorProyecto(p.project_id, p.kind) }} />
        <span class="nombre">{p.name}</span>
        <span class="detalle">
          {p.visible_count} {p.visible_count === 1 ? 'documento' : 'documentos'}
          {permiso && <> · de {p.owner_name} · <b>{permiso}</b></>}
        </span>
        <span class="cuando">{p.updated_at ? haceCuanto(p.updated_at) : 'Vacío'}</span>
      </A>
    </li>
  )
}

function NuevoProyecto({ onCancelar }: { onCancelar: () => void }) {
  const [nombre, setNombre] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  return (
    <form class="form-linea" onSubmit={async (e) => {
      e.preventDefault(); setEnviando(true); setError(null)
      try { const p = await api.crearProyecto(nombre); ir(`/proyectos/${p.project_id}`) } catch (err) { setError((err as Error).message); setEnviando(false) }
    }}>
      <div class="campo">
        <label for="np">Nombre del proyecto</label>
        <input id="np" class="entrada" value={nombre} autoFocus aria-invalid={!!error} onInput={(e) => setNombre((e.target as HTMLInputElement).value)} placeholder="Por ejemplo, Web de la tienda" />
        {error && <span class="fallo">{error}</span>}
      </div>
      <div class="fila-botones">
        <button class="boton principal" aria-busy={enviando} disabled={enviando}>Crear proyecto</button>
        <button class="boton texto" type="button" onClick={onCancelar}>Cancelar</button>
      </div>
    </form>
  )
}