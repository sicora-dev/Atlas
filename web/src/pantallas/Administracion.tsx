// Administración: invitaciones y cuentas. Solo para quien administra la instalación.
// No ve el contenido de nadie ni puede entrar como otra persona.
import { useState } from 'preact/hooks'
import { api, type AccountRow, type User } from '../api'
import { Copiar, Esqueleto, Fallo, fecha, haceCuanto, Tostada, useCarga, useTostada } from '../ui/base'

const ESTADO_INV = { pendiente: 'Pendiente', usada: 'Usada', caducada: 'Caducada', cancelada: 'Cancelada' } as const

export function Administracion({ yo }: { yo: User }) {
  const [inv, reintentarInv, ponerInv] = useCarga(() => api.invitaciones(), [])
  const [cuentas, reintentarC, ponerC] = useCarga(() => api.cuentas(), [])
  const [email, setEmail] = useState('')
  const [enlace, setEnlace] = useState<{ para: string; link: string; tipo: 'invitacion' | 'contrasena' } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [msg, setMsg] = useTostada()
  /** Error de una fila de cuentas (p. ej., la última cuenta de administración): se enseña debajo de esa fila. */
  const [falloFila, setFalloFila] = useState<{ user_id: string; texto: string } | null>(null)
  const accion = async (c: AccountRow, fn: () => Promise<void>) => {
    setFalloFila(null)
    try { await fn() } catch (err) { setFalloFila({ user_id: c.user_id, texto: (err as Error).message }) }
  }

  return (
    <div class="pagina admin">
      <header class="cabecera">
        <div>
          <h1 class="titulo-pagina">Administración</h1>
          <p class="subtitulo">Invita a personas y gestiona sus cuentas. Desde aquí no se ve el contenido de nadie.</p>
        </div>
      </header>

      <section class="bloque">
        <h2 class="seccion-titulo">Invitar a alguien</h2>
        <form class="form-linea horizontal" onSubmit={async (e) => {
          e.preventDefault(); setError(null)
          try {
            const r = await api.crearInvitacion(email)
            setEnlace({ para: r.invitation.email, link: r.link, tipo: 'invitacion' }); setEmail('')
            if (inv.estado === 'listo') ponerInv([r.invitation, ...inv.datos])
          } catch (err) { setError((err as Error).message) }
        }}>
          <div class="campo">
            <label for="inv-email">Correo</label>
            <input id="inv-email" class="entrada" type="email" value={email} aria-invalid={!!error} placeholder="persona@ejemplo.es" onInput={(e) => setEmail((e.target as HTMLInputElement).value)} />
            {error && <span class="fallo">{error}</span>}
          </div>
          <button class="boton principal" disabled={!email.includes('@')}>Crear invitación</button>
        </form>
        {enlace && (
          <div class="clave-nueva">
            <p><b>{enlace.tipo === 'invitacion' ? `Enlace para ${enlace.para}` : `Enlace para que ${enlace.para} cambie su contraseña`}</b></p>
            <div class="secreto"><code class="mono">{enlace.link}</code><Copiar texto={enlace.link} rotulo="Copiar enlace" /></div>
            <p class="q peque">Sirve una sola vez y caduca en 72 horas. Mándaselo por el canal que uses con esa persona. No lo volverás a ver aquí.</p>
          </div>
        )}
      </section>

      <div class="dos-columnas admin-rejilla">
        <section class="bloque">
          <h2 class="seccion-titulo">Cuentas</h2>
          {cuentas.estado === 'cargando' && <Esqueleto filas={4} />}
          {cuentas.estado === 'error' && <Fallo error={cuentas.error} reintentar={reintentarC} />}
          {cuentas.estado === 'listo' && (
            <ul class="filas-admin">
              {cuentas.datos.map((c) => (
                <li class={c.status === 'disabled' ? 'inactiva' : ''}>
                  <div>
                    <b>{c.display_name}</b>{c.role === 'admin' && <span class="distintivo ambar">Administra</span>}{c.status === 'disabled' && <span class="distintivo peligro">Inhabilitada</span>}
                    <div class="q peque">{c.email}{c.user_id === yo.user_id ? ' · eres tú' : ''} · desde el {fecha(c.created_at)}</div>
                    {falloFila?.user_id === c.user_id && <p class="fallo" role="alert">{falloFila.texto}</p>}
                  </div>
                  <div class="fila-botones">
                    <button class="boton texto peque" onClick={() => accion(c, async () => setEnlace({ para: c.display_name, link: await api.enlaceCambioContrasena(c.user_id), tipo: 'contrasena' }))}>Enlace de contraseña</button>
                    <button class={`boton peque${c.status === 'active' ? ' peligro' : ''}`} onClick={() => accion(c, async () => {
                      const n = await api.inhabilitarCuenta(c.user_id, c.status === 'active')
                      ponerC(cuentas.datos.map((x) => (x.user_id === n.user_id ? n : x)))
                      setMsg(n.status === 'disabled' ? `${n.display_name} ya no puede entrar` : `${n.display_name} puede volver a entrar`)
                    })}>{c.status === 'active' ? 'Inhabilitar' : 'Rehabilitar'}</button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section class="bloque">
          <h2 class="seccion-titulo">Invitaciones</h2>
          {inv.estado === 'cargando' && <Esqueleto filas={3} />}
          {inv.estado === 'error' && <Fallo error={inv.error} reintentar={reintentarInv} />}
          {inv.estado === 'listo' && inv.datos.length === 0 && <p class="q">No has invitado a nadie todavía.</p>}
          {inv.estado === 'listo' && inv.datos.length > 0 && (
            <ul class="filas-admin">
              {inv.datos.map((i) => (
                <li>
                  <div>
                    <b>{i.email}</b> <span class={`distintivo ${i.status === 'pendiente' ? 'ambar' : ''}`}>{ESTADO_INV[i.status]}</span>
                    <div class="q peque">Creada {haceCuanto(i.created_at).toLowerCase()}{i.status === 'pendiente' ? ` · caduca el ${fecha(i.expires_at)}` : ''}</div>
                  </div>
                  {i.status === 'pendiente' && (
                    <button class="boton texto peque" onClick={async () => {
                      try { const n = await api.cancelarInvitacion(i.invitation_id); ponerInv(inv.datos.map((x) => (x.invitation_id === n.invitation_id ? n : x))); setMsg('Invitación cancelada') } catch (err) { setMsg((err as Error).message) }
                    }}>Cancelar</button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <Tostada msg={msg} />
    </div>
  )
}
