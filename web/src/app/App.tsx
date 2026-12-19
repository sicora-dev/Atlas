// Armazón de la aplicación: navegación lateral (escritorio) o pestañas abajo (móvil) y enrutado.
import { useEffect, useState } from 'preact/hooks'
import { api, EVENTO_SIN_SESION, type Project, type User } from '../api'
import { A, Icono, registrarProyectos } from '../ui/base'
import { LogoAtlas } from '../ui/LogoAtlas'
import { coincide, ir, useRuta } from './ruta'
import { Grafo } from '../grafo/Grafo'
import { Inicio } from '../pantallas/Inicio'
import { Proyecto } from '../pantallas/Proyecto'
import { Documento } from '../pantallas/Documento'
import { Buscar } from '../pantallas/Buscar'
import { Bandeja } from '../pantallas/Bandeja'
import { Agentes } from '../pantallas/Agentes'
import { Administracion } from '../pantallas/Administracion'
import { Entrar, Invitacion, Contrasena, enlaceEnDireccion, EVENTO_CON_SESION } from '../pantallas/Cuenta'

type Tema = 'auto' | 'claro' | 'oscuro'

function aplicarTema(t: Tema) {
  if (t === 'auto') document.documentElement.removeAttribute('data-tema')
  else document.documentElement.setAttribute('data-tema', t)
}
function temaInicial(): Tema {
  const p = new URLSearchParams(location.search).get('tema')
  if (p === 'claro' || p === 'oscuro') return p
  const g = localStorage.getItem('tema')
  return g === 'claro' || g === 'oscuro' ? g : 'auto'
}

export function App() {
  const ruta = useRuta()
  const [tema, setTema] = useState<Tema>(temaInicial)
  const [yo, setYo] = useState<User | null | undefined>(undefined)
  const [pendientes, setPendientes] = useState(0)
  useEffect(() => aplicarTema(tema), [tema])
  // Quién ha entrado (lo avisa «Entrar» o «Crear cuenta») y sesión caducada (lo avisa la API con un 401)
  useEffect(() => {
    const con = (e: Event) => setYo((e as CustomEvent<User>).detail)
    const sin = () => { setYo(null); if (location.pathname !== '/entrar') ir('/entrar') }
    window.addEventListener(EVENTO_CON_SESION, con)
    window.addEventListener(EVENTO_SIN_SESION, sin)
    return () => { window.removeEventListener(EVENTO_CON_SESION, con); window.removeEventListener(EVENTO_SIN_SESION, sin) }
  }, [])
  useEffect(() => {
    if (ruta === '/entrar') return
    api.sesion().then(setYo, () => setYo(null))
    api.proyectos().then((ps: Project[]) => registrarProyectos(ps), () => {})
    api.propuestas().then((p) => setPendientes(p.length), () => {})
  }, [ruta === '/entrar'])

  // Pantallas sin sesión
  if (ruta === '/entrar') {
    const enlace = enlaceEnDireccion()
    return enlace === 'invitacion' ? <Invitacion /> : enlace === 'cambio' ? <Contrasena /> : <Entrar />
  }
  if (ruta === '/invitacion') return <Invitacion />
  if (ruta === '/contrasena') return <Contrasena />
  if (yo === null) { ir('/entrar'); return null }

  const cambiarTema = () => {
    const oscuroAhora = tema === 'oscuro' || (tema === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches)
    const t: Tema = oscuroAhora ? 'claro' : 'oscuro'
    localStorage.setItem('tema', t)
    setTema(t)
  }

  let pantalla
  let p: Record<string, string> | null
  if (ruta === '/') pantalla = <Inicio yo={yo ?? null} />
  else if ((p = coincide('/proyectos/:id', ruta))) pantalla = <Proyecto id={p.id!} />
  else if ((p = coincide('/documentos/:id', ruta))) pantalla = <Documento id={p.id!} />
  else if (ruta === '/buscar') pantalla = <Buscar />
  else if (ruta === '/grafo') pantalla = <Grafo />
  else if (ruta === '/bandeja') pantalla = <Bandeja onCambio={setPendientes} />
  else if (ruta === '/cuenta/conexiones') pantalla = <Agentes />
  else if (ruta === '/administracion') pantalla = yo?.role === 'admin' ? <Administracion yo={yo} /> : <NoEncontrada />
  else pantalla = <NoEncontrada />

  const nav = [
    { href: '/', n: 'inicio', t: 'Inicio', activo: ruta === '/' || ruta.startsWith('/proyectos') || ruta.startsWith('/documentos') },
    { href: '/buscar', n: 'buscar', t: 'Buscar', activo: ruta === '/buscar' },
    { href: '/grafo', n: 'grafo', t: 'Grafo', activo: ruta === '/grafo' },
    { href: '/bandeja', n: 'bandeja', t: 'Propuestas', activo: ruta === '/bandeja', contador: pendientes },
    { href: '/cuenta/conexiones', n: 'agentes', t: 'Conectar agentes', corto: 'Agentes', activo: ruta === '/cuenta/conexiones' },
  ]
  const oscuro = tema === 'oscuro' || (tema === 'auto' && typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches)

  return (
    <div class="armazon">
      <nav class="lateral" aria-label="Principal">
        <A class="marca" href="/"><LogoAtlas /><b>Atlas</b></A>
        <div class="nav">
          {nav.map((i) => (
            <A href={i.href} aria-current={i.activo ? 'page' : undefined}>
              <Icono n={i.n} />{i.t}{i.contador ? <span class="contador" aria-label={`${i.contador} pendientes`}>{i.contador}</span> : null}
            </A>
          ))}
          {yo?.role === 'admin' && (
            <A href="/administracion" aria-current={ruta === '/administracion' ? 'page' : undefined}><Icono n="admin" />Administración</A>
          )}
        </div>
        <div class="pie">
          <span class="quien">{yo?.display_name ?? ' '}</span>
          <div class="fila-pie">
            <button class="boton texto peque" onClick={cambiarTema}><Icono n={oscuro ? 'sol' : 'luna'} size={16} />{oscuro ? 'Modo claro' : 'Modo oscuro'}</button>
            <button class="boton texto peque" onClick={() => api.salir().then(() => ir('/entrar'))}><Icono n="salir" size={16} />Salir</button>
          </div>
        </div>
      </nav>

      <header class="barra-movil">
        <A class="marca" href="/"><LogoAtlas /><b>Atlas</b></A>
        <div class="fila-pie">
          {yo?.role === 'admin' && <A class="boton texto peque" href="/administracion" title="Administración"><Icono n="admin" size={18} /><span class="oculto-visual">Administración</span></A>}
          <button class="boton texto peque" onClick={cambiarTema} aria-label={oscuro ? 'Modo claro' : 'Modo oscuro'}><Icono n={oscuro ? 'sol' : 'luna'} size={18} /></button>
          <button class="boton texto peque" onClick={() => api.salir().then(() => ir('/entrar'))} aria-label="Salir"><Icono n="salir" size={18} /></button>
        </div>
      </header>

      <main class="principal" id="contenido">{pantalla}</main>

      <nav class="tabs-movil" aria-label="Principal">
        {nav.map((i) => (
          <A href={i.href} aria-current={i.activo ? 'page' : undefined}>
            <Icono n={i.n} size={22} />{i.corto ?? i.t}{i.contador ? <span class="contador">{i.contador}</span> : null}
          </A>
        ))}
      </nav>
    </div>
  )
}

function NoEncontrada() {
  return (
    <div class="pagina estrecha">
      <div class="estado">
        <h2>No lo encontramos</h2>
        <p>Esta página no existe o ya no tienes acceso.</p>
        <A class="boton" href="/">Volver al inicio</A>
      </div>
    </div>
  )
}