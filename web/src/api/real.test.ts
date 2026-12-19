// Pruebas de la API real con fetch simulado: rutas y cuerpos, mapeo de errores, invitación, kit, filtros del grafo y sesiones.
import { describe, expect, it } from 'vitest'
import { ApiReal, errorDe, MENSAJE, ULTIMA_ADMIN, type Fetch } from './real'
import { ApiError, type ConnectionStep } from './tipos'

interface Llamada { url: string; init: RequestInit }

/** fetch de mentira: guarda cada llamada y responde con `respuesta` (o lanza si es un Error). */
function simulado(respuesta: Response | Error | ((l: Llamada) => Response)) {
  const llamadas: Llamada[] = []
  const pedir: Fetch = async (url, init = {}) => {
    const l = { url, init }
    llamadas.push(l)
    if (respuesta instanceof Error) throw respuesta
    return typeof respuesta === 'function' ? respuesta(l) : respuesta.clone()
  }
  return { api: new ApiReal(pedir, 'https://cerebro.ejemplo.es'), llamadas }
}
const json = (estado: number, cuerpo: unknown) =>
  new Response(JSON.stringify(cuerpo), { status: estado, headers: { 'content-type': 'application/json' } })
const cuerpoDe = (l: Llamada) => JSON.parse(String(l.init.body))

async function fallo(p: Promise<unknown>): Promise<ApiError> {
  try { await p } catch (e) { expect(e).toBeInstanceOf(ApiError); return e as ApiError }
  throw new Error('Tenía que fallar')
}

describe('mapeo de errores', () => {
  it.each([
    [401, 'UNAUTHENTICATED'], [404, 'NOT_FOUND'], [403, 'FORBIDDEN'], [409, 'CONFLICT'],
    [400, 'INVALID'], [400, 'INVALID_LINK'], [500, 'INTERNAL'],
  ] as const)('HTTP %i con { error: %s } → ese código y su texto general', async (estado, codigo) => {
    const e = await errorDe(json(estado, { error: codigo }))
    expect(e.code).toBe(codigo)
    expect(e.message).toBe(MENSAJE[codigo])
  })

  it('sin cuerpo JSON, el código sale del estado HTTP', async () => {
    expect((await errorDe(new Response('<html>', { status: 404 }))).code).toBe('NOT_FOUND')
    expect((await errorDe(new Response('', { status: 502 }))).code).toBe('INTERNAL')
    expect((await errorDe(new Response('', { status: 418 }))).code).toBe('INVALID')
  })

  it('un código que no es del contrato no se cuela: se usa el del estado', async () => {
    expect((await errorDe(json(403, { error: 'ALGO_RARO' }))).code).toBe('FORBIDDEN')
  })

  it('si el cuerpo trae message, se enseña ese texto (B2-4)', async () => {
    const e = await errorDe(json(400, { error: 'INVALID', message: 'Texto del servidor.' }), { INVALID: 'Texto de la web.' })
    expect(e.message).toBe('Texto del servidor.')
  })

  it('sin message, gana el texto de la función sobre el general', async () => {
    expect((await errorDe(json(400, { error: 'INVALID' }), { INVALID: 'Texto de la web.' })).message).toBe('Texto de la web.')
  })

  it('sin respuesta del servidor → NETWORK (solo de la web)', async () => {
    const { api } = simulado(new TypeError('Failed to fetch'))
    const e = await fallo(api.proyectos())
    expect(e.code).toBe('NETWORK')
    expect(e.message).toBe(MENSAJE.NETWORK)
  })

  it('inhabilitar la última cuenta de administración → texto literal', async () => {
    const { api, llamadas } = simulado(json(400, { error: 'INVALID' }))
    const e = await fallo(api.inhabilitarCuenta('u1', true))
    expect(e.message).toBe(ULTIMA_ADMIN)
    expect(e.message).toBe('No se puede inhabilitar: es la última cuenta de administración activa.')
    expect(llamadas[0]!.url).toBe('/api/admin/cuentas/u1/inhabilitada')
    expect(llamadas[0]!.init.method).toBe('PUT')
    expect(cuerpoDe(llamadas[0]!)).toEqual({ disabled: true })
  })

  it('…y si el servidor manda message, se enseña el suyo', async () => {
    const { api } = simulado(json(400, { error: 'INVALID', message: 'Otro texto del servidor.' }))
    expect((await fallo(api.inhabilitarCuenta('u1', true))).message).toBe('Otro texto del servidor.')
  })

  it('entrar con datos malos: 401 con texto en llano', async () => {
    const { api } = simulado(json(401, { error: 'UNAUTHENTICATED' }))
    const e = await fallo(api.entrar('a@b.es', 'mala'))
    expect(e.code).toBe('UNAUTHENTICATED')
    expect(e.message).toBe('El correo o la contraseña no son correctos.')
  })

  it('sesion(): 401 es «sin sesión» (null); otro error se relanza', async () => {
    expect(await simulado(json(401, { error: 'UNAUTHENTICATED' })).api.sesion()).toBeNull()
    expect((await fallo(simulado(json(500, { error: 'INTERNAL' })).api.sesion())).code).toBe('INTERNAL')
  })

  it('204 sin cuerpo → undefined', async () => {
    const { api, llamadas } = simulado(new Response(null, { status: 204 }))
    await expect(api.salir()).resolves.toBeUndefined()
    expect(llamadas[0]!.init.method).toBe('DELETE')
  })
})

describe('invitación (choque 5 de DUDAS)', () => {
  it('consulta con POST y el secreto en el cuerpo, nunca en la ruta', async () => {
    const { api, llamadas } = simulado(json(200, { email: 'eva@ejemplo.es', expires_at: '2026-12-21T12:00:00.000Z' }))
    const r = await api.invitacion('secreto-123')
    expect(r).toEqual({ email: 'eva@ejemplo.es', expires_at: '2026-12-21T12:00:00.000Z' })
    expect(llamadas[0]!.url).toBe('/api/invitacion/consultar')
    expect(llamadas[0]!.url).not.toContain('secreto-123')
    expect(llamadas[0]!.init.method).toBe('POST')
    expect(cuerpoDe(llamadas[0]!)).toEqual({ token: 'secreto-123' })
  })

  it('INVALID_LINK → «Este enlace ya no sirve.»', async () => {
    const { api } = simulado(json(400, { error: 'INVALID_LINK' }))
    const e = await fallo(api.invitacion('usado'))
    expect(e.code).toBe('INVALID_LINK')
    expect(e.message).toBe('Este enlace ya no sirve.')
  })

  it('aceptar: POST /api/registro con token, nombre y contraseña', async () => {
    const yo = { user_id: 'u2', email: 'eva@ejemplo.es', display_name: 'Eva', role: 'member', status: 'active' }
    const { api, llamadas } = simulado(json(201, yo))
    expect(await api.aceptarInvitacion('s', 'Eva', 'contraseña-1')).toEqual(yo)
    expect(llamadas[0]!.url).toBe('/api/registro')
    expect(cuerpoDe(llamadas[0]!)).toEqual({ token: 's', display_name: 'Eva', password: 'contraseña-1' })
  })

  it('aceptar con un correo que ya tiene cuenta: 409 con texto propio', async () => {
    const { api } = simulado(json(409, { error: 'CONFLICT' }))
    expect((await fallo(api.aceptarInvitacion('s', 'Eva', 'contraseña-1'))).message).toBe('Ese correo ya tiene cuenta. Entra con él.')
  })

  it('cambio de contraseña con enlace usado → INVALID_LINK', async () => {
    const { api, llamadas } = simulado(json(400, { error: 'INVALID_LINK' }))
    expect((await fallo(api.cambiarContrasena('s', 'contraseña-1'))).code).toBe('INVALID_LINK')
    expect(llamadas[0]!.url).toBe('/api/contrasena')
  })
})

describe('kit de conexión (F22)', () => {
  const PASOS: ConnectionStep[] = [
    { title: 'Conecta Claude Code al cerebro', explanation: 'a', code: 'claude mcp add …' },
    { title: 'Activa el recuerdo automático', explanation: 'b', code: 'curl …', where: '~/.claude/settings.json' },
    { title: 'Dile al agente que lo use', explanation: 'c', code: '## Cerebro compartido', where: 'CLAUDE.md' },
    { title: 'Comprueba que funciona', explanation: 'd', code: '¿Qué sabe el cerebro de este proyecto?' },
  ]

  it('pide GET /api/kit/:cliente y devuelve los pasos tal cual (cuatro)', async () => {
    const { api, llamadas } = simulado(json(200, PASOS))
    const r = await api.kitConexion('claude_code')
    expect(llamadas[0]!.url).toBe('/api/kit/claude_code')
    expect(llamadas[0]!.init.method).toBe('GET')
    expect(r).toEqual(PASOS)
    expect(r).toHaveLength(4)
  })

  it('Hermes por su ruta', async () => {
    const { api, llamadas } = simulado(json(200, PASOS))
    await api.kitConexion('hermes')
    expect(llamadas[0]!.url).toBe('/api/kit/hermes')
  })

  it('cliente que el servidor no conoce → 400 INVALID', async () => {
    const { api } = simulado(json(400, { error: 'INVALID' }))
    expect((await fallo(api.kitConexion('hermes'))).code).toBe('INVALID')
  })

  it('la dirección MCP la calcula la web: origen + /mcp', () => {
    expect(simulado(json(200, [])).api.direccionMcp()).toBe('https://cerebro.ejemplo.es/mcp')
  })

  it('crear clave: POST /api/claves y el secreto vuelve una sola vez', async () => {
    const nueva = { key: { key_id: 'k1', name: 'Hermes', project_ids: ['p1'], permission: 'write', created_at: 'x', last_used_at: null, revoked_at: null }, secret: 'cb_' + 'a'.repeat(43) }
    const { api, llamadas } = simulado(json(201, nueva))
    expect(await api.crearClave('Hermes', ['p1'], 'write')).toEqual(nueva)
    expect(cuerpoDe(llamadas[0]!)).toEqual({ name: 'Hermes', project_ids: ['p1'], permission: 'write' })
  })

  it('revocar clave: DELETE /api/claves/:id', async () => {
    const { api, llamadas } = simulado(json(200, { key_id: 'k1', revoked_at: '2026-12-18T00:00:00Z' }))
    await api.revocarClave('k1')
    expect(llamadas[0]!.url).toBe('/api/claves/k1')
    expect(llamadas[0]!.init.method).toBe('DELETE')
  })
})

describe('otras rutas del contrato', () => {
  it('buscar devuelve .results y no manda include_quiet', async () => {
    const r = { document: { document_id: 'd1', project_id: 'p1', project_name: 'Atlas', type: 'guia', title: 'Normas' }, snippet: '…', tags: [], pinned: false, match: 'palabras' }
    const { api, llamadas } = simulado(json(200, { results: [r], next_cursor: null }))
    expect(await api.buscar('viernes', { project_ids: ['p1', 'p2'], types: ['guia'] })).toEqual([r])
    const u = new URL(llamadas[0]!.url, 'http://x')
    expect(u.pathname).toBe('/api/buscar')
    expect(u.searchParams.get('q')).toBe('viernes')
    expect(u.searchParams.get('project_ids')).toBe('p1,p2')
    expect(u.searchParams.get('types')).toBe('guia')
    expect(u.searchParams.has('include_quiet')).toBe(false)
  })

  it('quitar repositorio y quitar enlace llevan cuerpo en el DELETE', async () => {
    const { api, llamadas } = simulado(json(200, {}))
    await api.quitarRepositorio('p1', 'github.com/a/b')
    await api.quitarEnlace('d1', 'd2', 'relaciona')
    expect(llamadas.map((l) => [l.init.method, l.url, cuerpoDe(l)])).toEqual([
      ['DELETE', '/api/proyectos/p1/repositorios', { url: 'github.com/a/b' }],
      ['DELETE', '/api/enlaces', { from_document_id: 'd1', to_document_id: 'd2', type: 'relaciona' }],
    ])
  })

  it('confirmar una sugerencia es un enlace «relaciona»', async () => {
    const { api, llamadas } = simulado(json(200, {}))
    await api.confirmarSugerencia('d1', 'd2')
    expect(llamadas[0]!.url).toBe('/api/enlaces')
    expect(cuerpoDe(llamadas[0]!)).toEqual({ from_document_id: 'd1', to_document_id: 'd2', type: 'relaciona' })
  })

  it('herencia manda inherits_project; el enlace de contraseña devuelve link', async () => {
    const { api, llamadas } = simulado((l) => (l.url.endsWith('enlace-contrasena') ? json(201, { link: 'https://x/entrar#cambio=s' }) : json(200, {})))
    await api.heredarProyecto('d1', false)
    expect(cuerpoDe(llamadas[0]!)).toEqual({ inherits_project: false })
    expect(await api.enlaceCambioContrasena('u1')).toBe('https://x/entrar#cambio=s')
  })

  it('los identificadores van codificados en la ruta', async () => {
    const { api, llamadas } = simulado(json(200, {}))
    await api.documento('a/b?c')
    expect(llamadas[0]!.url).toBe('/api/documentos/a%2Fb%3Fc')
  })
})

describe('grafo con filtros en el servidor (ronda B3, decisión 10)', () => {
  const escena = { nodes: [], edges: [], too_big: false }

  it('sin filtros: GET /api/grafo sin parámetros', async () => {
    const { api, llamadas } = simulado(json(200, escena))
    await api.grafo()
    await api.grafo({})
    await api.grafo({ project_ids: [], types: [], link_types: [], cross_only: false })
    expect(llamadas.map((l) => l.url)).toEqual(['/api/grafo', '/api/grafo', '/api/grafo'])
    expect(llamadas[0]!.init.method).toBe('GET')
  })

  it('cada lista va separada por comas y cross_only como 1', async () => {
    const { api, llamadas } = simulado(json(200, escena))
    await api.grafo({ project_ids: ['atlas', 'boreal'], types: ['guia', 'decision'], link_types: ['depende_de', 'relaciona'], cross_only: true })
    const u = new URL(llamadas[0]!.url, 'http://x')
    expect(u.pathname).toBe('/api/grafo')
    expect(u.searchParams.get('project_ids')).toBe('atlas,boreal')
    expect(u.searchParams.get('types')).toBe('guia,decision')
    expect(u.searchParams.get('link_types')).toBe('depende_de,relaciona')
    expect(u.searchParams.get('cross_only')).toBe('1')
    expect([...u.searchParams.keys()].sort()).toEqual(['cross_only', 'link_types', 'project_ids', 'types'])
  })

  it('solo van los filtros elegidos; un id raro va codificado', async () => {
    const { api, llamadas } = simulado(json(200, escena))
    await api.grafo({ project_ids: ['p&1', 'p 2'] })
    expect(llamadas[0]!.url).toBe('/api/grafo?project_ids=p%261%2Cp+2')
    const u = new URL(llamadas[0]!.url, 'http://x')
    expect(u.searchParams.get('project_ids')).toBe('p&1,p 2')
    expect(u.searchParams.has('types')).toBe(false)
    expect(u.searchParams.has('cross_only')).toBe(false)
  })

  it('too_big llega tal cual para que la web enseñe el aviso', async () => {
    const { api } = simulado(json(200, { nodes: [], edges: [], too_big: true }))
    expect((await api.grafo()).too_big).toBe(true)
  })
})

describe('sesiones de los agentes (B3b, F30)', () => {
  const base = { key_name: 'Hermes', client: 'hermes', started_at: '2026-12-18T09:00:00.000Z', ended_at: null, prompts: [], episodes: [] }

  it('GET /api/sesiones y los tres casos: proyecto visible, proyecto perdido y sin proyecto', async () => {
    const { api, llamadas } = simulado(json(200, [
      { ...base, session_id: 's1', project_id: 'p1', project_name: 'Atlas', project_lost: false },
      { ...base, session_id: 's2', project_id: null, project_name: null, project_lost: true },
      { ...base, session_id: 's3', project_id: null, project_name: null, project_lost: false },
    ]))
    const r = await api.sesiones()
    expect(llamadas[0]!.url).toBe('/api/sesiones')
    expect(r.map((s) => [s.session_id, s.project_id, s.project_name, s.project_lost])).toEqual([
      ['s1', 'p1', 'Atlas', false],
      ['s2', null, null, true],
      ['s3', null, null, false],
    ])
  })

  it('con project_lost: true no se cuela ni el id ni el nombre del proyecto', async () => {
    const { api } = simulado(json(200, [{ ...base, session_id: 's2', project_id: 'p-viejo', project_name: 'Viejo', project_lost: true }]))
    const [s] = await api.sesiones()
    expect(s).toMatchObject({ project_id: null, project_name: null, project_lost: true })
  })

  it('un servidor anterior sin project_lost: se toma como false (sin proyecto, no perdido)', async () => {
    const { api } = simulado(json(200, [{ ...base, session_id: 's3', project_id: null, project_name: null }]))
    expect((await api.sesiones())[0]!.project_lost).toBe(false)
  })

  it('el resumen de cierre llega como una entrada más de prompts y no se toca', async () => {
    const cierre = { at: '2026-12-18T09:40:00.000Z', text: 'Sesión de Hermes cerrada.\n\nÚltima respuesta del agente:\nHecho.' }
    const { api } = simulado(json(200, [{ ...base, session_id: 's1', project_id: 'p1', project_name: 'Atlas', project_lost: false, prompts: [cierre] }]))
    const [s] = await api.sesiones()
    expect(s!.prompts).toEqual([cierre])
    expect(s!.episodes).toEqual([])
  })
})

describe('por qué se cerró una sesión (B4, F35)', () => {
  const base = { key_name: 'Hermes', client: 'hermes', project_id: 'p1', project_name: 'Atlas', project_lost: false, started_at: '2026-12-18T09:00:00.000Z', prompts: [], episodes: [] }

  it('cliente, inactividad y abierta llegan tal cual', async () => {
    const { api } = simulado(json(200, [
      { ...base, session_id: 's1', ended_at: '2026-12-18T10:00:00.000Z', end_reason: 'cliente' },
      { ...base, session_id: 's2', ended_at: '2026-12-18T09:30:00.000Z', end_reason: 'inactividad' },
      { ...base, session_id: 's3', ended_at: null, end_reason: null },
    ]))
    expect((await api.sesiones()).map((s) => [s.session_id, s.end_reason])).toEqual([['s1', 'cliente'], ['s2', 'inactividad'], ['s3', null]])
  })

  it('una sesión abierta nunca lleva motivo de cierre', async () => {
    const { api } = simulado(json(200, [{ ...base, session_id: 's1', ended_at: null, end_reason: 'inactividad' }]))
    expect((await api.sesiones())[0]!.end_reason).toBeNull()
  })

  it('un servidor anterior sin end_reason, o con un motivo desconocido: null (no se inventa)', async () => {
    const { api } = simulado(json(200, [
      { ...base, session_id: 's1', ended_at: '2026-12-18T10:00:00.000Z' },
      { ...base, session_id: 's2', ended_at: '2026-12-18T10:00:00.000Z', end_reason: 'otro' },
    ]))
    expect((await api.sesiones()).map((s) => s.end_reason)).toEqual([null, null])
  })

  it('con project_lost también se conserva el motivo de cierre', async () => {
    const { api } = simulado(json(200, [{ ...base, session_id: 's1', project_id: 'p-viejo', project_name: 'Viejo', project_lost: true, ended_at: '2026-12-18T10:00:00.000Z', end_reason: 'inactividad' }]))
    expect((await api.sesiones())[0]).toMatchObject({ project_id: null, project_name: null, project_lost: true, end_reason: 'inactividad' })
  })
})
