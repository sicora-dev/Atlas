// Entrar, aceptar invitación y cambiar contraseña. Sin alta abierta: solo por invitación.
import type { ComponentChildren } from 'preact'
import { useState } from 'preact/hooks'
import { api, type ApiError, type User } from '../api'
import { ir } from '../app/ruta'
import { LogoAtlas } from '../ui/LogoAtlas'
import { A, Esqueleto, useCarga } from '../ui/base'
import { colocar } from '../grafo/layout'

function Marco({ titulo, children, sub }: { titulo: string; sub?: string; children: ComponentChildren }) {
  return (
    <div class="acceso">
      <div class="acceso-caja">
        <div class="marca acceso-marca"><LogoAtlas size={32} /><b>Atlas</b></div>
        <h1 class="titulo-pagina">{titulo}</h1>
        {sub && <p class="subtitulo">{sub}</p>}
        {children}
      </div>
      <CampoNeuronal />
    </div>
  )
}

/** Fondo de la pantalla de acceso: un cerebro de mentira (no hay sesión, no se enseña nada real),
 *  colocado con el mismo cálculo que el grafo. Sin texto encima. */
const CAMPO = (() => {
  const grupos = ['g0', 'g1', 'g2', 'g3', 'g4']
  const nodos = Array.from({ length: 46 }, (_, i) => ({ id: `n${i}`, grupo: grupos[i % 5]!, grado: (i * 7) % 5 }))
  const aristas: { a: string; b: string; cruce: boolean }[] = []
  for (let i = 0; i < 46; i++) {
    const j = (i + 5) % 46, k = (i + 10) % 46
    aristas.push({ a: `n${i}`, b: `n${j}`, cruce: false })
    if (i % 3 === 0) aristas.push({ a: `n${i}`, b: `n${k}`, cruce: false })
    if (i % 9 === 0) aristas.push({ a: `n${i}`, b: `n${(i + 7) % 46}`, cruce: true })
  }
  return { nodos, aristas, col: colocar(nodos, aristas, grupos, 'g0') }
})()

function CampoNeuronal() {
  const { nodos, aristas, col } = CAMPO
  const color = (g: string) => `var(--lobulo-${g.slice(1)})`
  return (
    <svg class="campo-neuronal" viewBox={`${col.minX - 30} ${col.minY - 30} ${col.ancho + 60} ${col.alto + 60}`} aria-hidden="true">
      <defs><filter id="difuso-acceso" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="28" /></filter></defs>
      {col.lobulos.map((l) => <circle cx={l.x} cy={l.y} r={l.r * 0.85} fill={color(l.grupo)} filter="url(#difuso-acceso)" class="lobulo" />)}
      {aristas.map((e) => {
        const a = col.pos.get(e.a)!, b = col.pos.get(e.b)!
        return e.cruce
          ? <path d={`M${a.x} ${a.y}Q${(a.x + b.x) * 0.17} ${(a.y + b.y) * 0.17} ${b.x} ${b.y}`} fill="none" class="cruce" />
          : <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
      })}
      {nodos.map((n, i) => { const p = col.pos.get(n.id)!; return <circle cx={p.x} cy={p.y} r={4 + n.grado} fill={color(n.grupo)} class={i === 12 ? 'viva' : ''} /> })}
    </svg>
  )
}

function Error({ e }: { e: string | null }) { return e ? <p class="fallo" role="alert">{e}</p> : null }

/** Aviso a la app de quién ha entrado: así no vuelve a «Entrar» mientras pregunta por la sesión. */
export const EVENTO_CON_SESION = 'cerebro:con-sesion'
function entro(u: User) {
  window.dispatchEvent(new CustomEvent<User>(EVENTO_CON_SESION, { detail: u }))
  history.replaceState(null, '', location.pathname + location.search) // el secreto del enlace no se queda en la barra
  ir('/')
}

/** Qué enlace trae la dirección: `/entrar#invitacion=…` o `/entrar#cambio=…` (los genera el servidor). */
export function enlaceEnDireccion(): 'invitacion' | 'cambio' | null {
  const h = new URLSearchParams(location.hash.slice(1))
  return h.has('invitacion') ? 'invitacion' : h.has('cambio') ? 'cambio' : null
}

export function Entrar() {
  const [email, setEmail] = useState('')
  const [pass, setPass] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  return (
    <Marco titulo="Entrar" sub="Con el correo y la contraseña de tu cuenta.">
      <form class="form-acceso-cuenta" onSubmit={async (e) => {
        e.preventDefault(); setEnviando(true); setError(null)
        try { entro(await api.entrar(email, pass)) } catch (err) { setError((err as Error).message); setEnviando(false) }
      }}>
        <div class="campo"><label for="e">Correo</label><input id="e" class="entrada" type="email" autoComplete="email" value={email} onInput={(e) => setEmail((e.target as HTMLInputElement).value)} /></div>
        <div class="campo"><label for="p">Contraseña</label><input id="p" class="entrada" type="password" autoComplete="current-password" value={pass} aria-invalid={!!error} onInput={(e) => setPass((e.target as HTMLInputElement).value)} /></div>
        <Error e={error} />
        <button class="boton principal ancho" aria-busy={enviando} disabled={enviando}>Entrar</button>
      </form>
      <p class="q peque nota-acceso">Solo se entra por invitación. Si has olvidado la contraseña, pide a quien administra Atlas un enlace para cambiarla.</p>
    </Marco>
  )
}

/** Secreto del enlace. Va en el fragmento (#), que el navegador nunca manda al servidor ni a otras webs. */
function token() {
  const h = new URLSearchParams(location.hash.slice(1))
  return h.get('invitacion') ?? h.get('cambio') ?? h.get('t') ?? ''
}

export function Invitacion() {
  const [carga] = useCarga(() => api.invitacion(token()), [])
  const [nombre, setNombre] = useState('')
  const [pass, setPass] = useState('')
  const [pass2, setPass2] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [roto, setRoto] = useState<ApiError | null>(null)
  const [enviando, setEnviando] = useState(false)
  if (roto) return <EnlaceRoto e={roto} />
  if (carga.estado === 'cargando') return <Marco titulo="Tu invitación"><Esqueleto filas={4} /></Marco>
  if (carga.estado === 'error') return <EnlaceRoto e={carga.error} />
  return (
    <Marco titulo="Crea tu cuenta" sub={`Te han invitado con ${carga.datos.email}.`}>
      <form class="form-acceso-cuenta" onSubmit={async (e) => {
        e.preventDefault(); setError(null)
        if (pass !== pass2) { setError('Las dos contraseñas no coinciden.'); return }
        setEnviando(true)
        try { entro(await api.aceptarInvitacion(token(), nombre, pass)) } catch (err) {
          const ae = err as ApiError
          if (ae.code === 'INVALID_LINK') setRoto(ae); else { setError(ae.message); setEnviando(false) }
        }
      }}>
        <div class="campo"><label for="n">Tu nombre</label><input id="n" class="entrada" autoComplete="name" value={nombre} onInput={(e) => setNombre((e.target as HTMLInputElement).value)} /><span class="ayuda">Es lo que verán las personas con las que compartas.</span></div>
        <div class="campo"><label for="p1">Contraseña</label><input id="p1" class="entrada" type="password" autoComplete="new-password" value={pass} onInput={(e) => setPass((e.target as HTMLInputElement).value)} /><span class="ayuda">Al menos 8 caracteres.</span></div>
        <div class="campo"><label for="p2">Repite la contraseña</label><input id="p2" class="entrada" type="password" autoComplete="new-password" value={pass2} onInput={(e) => setPass2((e.target as HTMLInputElement).value)} /></div>
        <Error e={error} />
        <button class="boton principal ancho" aria-busy={enviando} disabled={enviando || !nombre.trim()}>Crear cuenta y entrar</button>
      </form>
      <p class="q peque nota-acceso">Tendrás un cerebro personal que solo ves tú.</p>
    </Marco>
  )
}

export function Contrasena() {
  const [pass, setPass] = useState('')
  const [pass2, setPass2] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [roto, setRoto] = useState<ApiError | null>(null)
  const [hecho, setHecho] = useState(false)
  const [enviando, setEnviando] = useState(false)
  if (roto) return <EnlaceRoto e={roto} />
  if (hecho) return <Marco titulo="Contraseña cambiada" sub="Ya puedes entrar con la nueva."><a class="boton principal ancho" href="/entrar">Entrar</a></Marco>
  return (
    <Marco titulo="Nueva contraseña" sub="Este enlace sirve una sola vez.">
      <form class="form-acceso-cuenta" onSubmit={async (e) => {
        e.preventDefault(); setError(null)
        if (pass !== pass2) { setError('Las dos contraseñas no coinciden.'); return }
        setEnviando(true)
        try { await api.cambiarContrasena(token(), pass); setHecho(true) } catch (err) {
          const ae = err as ApiError
          if (ae.code === 'INVALID_LINK') setRoto(ae); else { setError(ae.message); setEnviando(false) }
        }
      }}>
        <div class="campo"><label for="c1">Contraseña nueva</label><input id="c1" class="entrada" type="password" autoComplete="new-password" value={pass} onInput={(e) => setPass((e.target as HTMLInputElement).value)} /><span class="ayuda">Al menos 8 caracteres.</span></div>
        <div class="campo"><label for="c2">Repítela</label><input id="c2" class="entrada" type="password" autoComplete="new-password" value={pass2} onInput={(e) => setPass2((e.target as HTMLInputElement).value)} /></div>
        <Error e={error} />
        <button class="boton principal ancho" aria-busy={enviando} disabled={enviando}>Cambiar contraseña</button>
      </form>
    </Marco>
  )
}

function EnlaceRoto({ e }: { e: ApiError }) {
  const red = e.code === 'NETWORK'
  return (
    <Marco titulo={red ? 'No hay conexión' : 'Este enlace ya no sirve'} sub={red ? 'Prueba otra vez en un momento.' : 'Puede que ya se haya usado o que hayan pasado más de 72 horas. Pide otro a la persona que te lo mandó.'}>
      <a class="boton ancho" href="/entrar">Ir a entrar</a>
    </Marco>
  )
}