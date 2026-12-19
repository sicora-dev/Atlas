#!/usr/bin/env node
// Gancho de Claude Code para Atlas (D15.2, D16.2). Node 22 o más, sin dependencias.
// Uso en hooks.json: node atlas-gancho.mjs <session-start|user-prompt-submit|pre-compact|subagent-stop|stop|session-end>
// Lee ATLAS_URL y ATLAS_CLAVE del entorno; si faltan, CEREBRO_URL y CEREBRO_CLAVE, los nombres de antes de Atlas (B6).
// La clave nunca va en un archivo del proyecto.
// Todo el gancho tiene 3 s en total (no por llamada): si Atlas no responde a tiempo, o falta algo, sale con 0 y
// sin texto y Claude Code sigue sin él (revisión B2, m3).
// Campos de cada evento: https://code.claude.com/docs/en/hooks (session_id, transcript_path, cwd, source, prompt,
// trigger, agent_id, agent_type, last_assistant_message, stop_hook_active, reason).
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const URL_BASE = (process.env.ATLAS_URL || process.env.CEREBRO_URL || '').replace(/\/+$/, '')
const CLAVE = process.env.ATLAS_CLAVE || process.env.CEREBRO_CLAVE || ''
const TOPE_MS = 3000
const FIN = Date.now() + TOPE_MS
const queda = () => FIN - Date.now()
const DISPARADORES = 'una decisión, una corrección o preferencia de la persona, un error resuelto con su causa, un descubrimiento o un intento fallido'

async function leerEntrada() {
  let texto = ''
  for await (const trozo of process.stdin) texto += trozo
  try {
    return JSON.parse(texto || '{}')
  } catch {
    return {}
  }
}

/** Llama a una herramienta de Atlas por MCP (JSON-RPC sobre HTTP). Lanza si no responde o da error. */
async function herramienta(name, args) {
  if (enPausa()) throw new Error('en pausa')
  if (queda() <= 0) {
    pausar()
    throw new Error('sin tiempo')
  }
  let r
  let texto = ''
  try {
    r = await fetch(`${URL_BASE}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-06-18', authorization: `Bearer ${CLAVE}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
      signal: AbortSignal.timeout(Math.max(1, queda())),
    })
    if (r.ok) texto = (await r.text()).trim()
  } catch (error) {
    // Fallo de red o tiempo agotado: 60 s sin volver a llamar (B3b). Un error HTTP (clave revocada) no pausa.
    pausar()
    throw error
  }
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  const linea = texto.startsWith('{') ? texto : (texto.split('\n').filter((l) => l.startsWith('data:')).pop() ?? '').slice(5)
  const res = JSON.parse(linea).result
  if (!res || res.isError) throw new Error(res?.structuredContent?.error ?? 'error')
  return res.structuredContent
}

// Estado por sesión de Claude Code: el session_id de Atlas, en un archivo propio (0600) de la carpeta temporal. La carpeta
// conserva el nombre de antes de Atlas (B6): así una sesión abierta durante el cambio no pierde su estado ni su pausa.
const carpeta = join(tmpdir(), 'cerebro-gancho')
// La huella mezcla dirección, clave y sesión: dos cuentas o dos servidores nunca comparten estado.
const archivoEstado = (id) => join(carpeta, `${createHash('sha256').update(`${URL_BASE}\n${CLAVE}\n${id}`).digest('hex').slice(0, 32)}.json`)
function leerEstado(id) {
  try {
    return JSON.parse(readFileSync(archivoEstado(id), 'utf8'))
  } catch {
    return null
  }
}
function guardarEstado(id, estado) {
  mkdirSync(carpeta, { recursive: true, mode: 0o700 })
  writeFileSync(archivoEstado(id), JSON.stringify(estado), { mode: 0o600 })
}

// Pausa tras un fallo de red o un tiempo agotado (B3b): 60 s sin llamar a Atlas. La marca es un archivo de la misma
// carpeta, por dirección y clave: con Atlas caído, cada gancho sale enseguida en vez de esperar 3 s.
const PAUSA_MS = 60_000
const archivoPausa = () => join(carpeta, `pausa-${createHash('sha256').update(`${URL_BASE}\n${CLAVE}`).digest('hex').slice(0, 32)}.json`)
function enPausa() {
  try {
    return Number(JSON.parse(readFileSync(archivoPausa(), 'utf8')).hasta) > Date.now()
  } catch {
    return false
  }
}
function pausar() {
  try {
    mkdirSync(carpeta, { recursive: true, mode: 0o700 })
    writeFileSync(archivoPausa(), JSON.stringify({ hasta: Date.now() + PAUSA_MS }), { mode: 0o600 })
  } catch {}
}

function repositorio(cwd) {
  try {
    return execFileSync('git', ['remote', 'get-url', 'origin'], { cwd, timeout: Math.max(1, Math.min(2000, queda())), stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() || null
  } catch {
    return null
  }
}

/** Última respuesta del agente, leída del transcript (JSONL). */
function ultimaRespuesta(ruta) {
  let respuesta = ''
  let lineas = []
  try {
    lineas = readFileSync(ruta, 'utf8').split('\n')
  } catch {
    return respuesta
  }
  const texto = (c) => (typeof c === 'string' ? c : Array.isArray(c) ? c.filter((x) => x?.type === 'text').map((x) => x.text).join('\n') : '')
  for (const l of lineas) {
    let e
    try {
      e = JSON.parse(l)
    } catch {
      continue
    }
    const t = texto(e?.message?.content).trim()
    if (t && e.type === 'assistant') respuesta = t
  }
  return respuesta
}

/** Peticiones de la persona desde el último episode_save del agente (B4), leídas del transcript: cuenta las entradas
 *  `user` con texto (no los resultados de herramientas ni las de sistema) y vuelve a 0 con cada llamada a episode_save,
 *  con cualquier nombre de la conexión MCP: mcp__atlas__episode_save o mcp__cerebro__episode_save, el de antes (B6). */
const CADA_PETICIONES = 10
function sinGuardar(ruta) {
  let lineas = []
  try {
    lineas = readFileSync(ruta, 'utf8').split('\n')
  } catch {
    return { peticiones: 0, guardados: 0 }
  }
  let peticiones = 0
  let guardados = 0
  for (const l of lineas) {
    let e
    try {
      e = JSON.parse(l)
    } catch {
      continue
    }
    const c = e?.message?.content
    if (e?.type === 'user' && !e.isMeta) {
      const resultado = Array.isArray(c) && c.some((x) => x?.type === 'tool_result')
      const texto = typeof c === 'string' ? c : Array.isArray(c) ? c.filter((x) => x?.type === 'text').map((x) => x.text).join('') : ''
      if (!resultado && texto.trim()) peticiones++
    }
    if (e?.type === 'assistant' && Array.isArray(c) && c.some((x) => x?.type === 'tool_use' && /(^|__)episode_save$/.test(String(x.name ?? '')))) {
      guardados++
      peticiones = 0
    }
  }
  return { peticiones, guardados }
}

/** Resumen mecánico (cabecera y última respuesta del agente; las peticiones ya están en el rastro). Puede citar lo privado
 *  de su autor: va solo a su rastro privado, nunca a un proyecto (revisión B2, G1). */
function resumen(e, cabecera) {
  const respuesta = ultimaRespuesta(e.transcript_path)
  return [cabecera, respuesta ? `Última respuesta del agente:\n${respuesta.slice(0, 2000)}` : ''].filter(Boolean).join('\n\n')
}

const lista = (titulo, items) => (items.length ? [`### ${titulo}`, ...items.map((x) => `- [${x.type}] ${x.title} (${x.document_id})${x.reason ? ` · ${x.reason}` : ''}: ${x.snippet.replace(/\s+/g, ' ').slice(0, 300)}`)] : [])

async function inicio(e) {
  const repo = repositorio(e.cwd || process.cwd())
  const destino = repo ? await herramienta('project_resolve', { repo_url: repo }) : null
  let estado = leerEstado(e.session_id)
  if (!estado) {
    // Con una clave de solo lectura session_start da FORBIDDEN, pero el contexto llega igual (revisión B2, I2). Se apunta en
    // el estado de la sesión de Claude Code para no volver a intentarlo.
    try {
      const s = await herramienta('session_start', { client: 'claude_code', ...(repo ? { repo_url: repo } : {}) })
      estado = { session_id: s.session_id, project_id: s.project_id, avisado: false }
    } catch (error) {
      if (error?.message !== 'FORBIDDEN') throw error
      estado = { session_id: null, project_id: destino?.project_id ?? null, avisado: true }
    }
    guardarEstado(e.session_id, estado)
  }
  const salida = ['## Atlas (memoria compartida del equipo)']
  const proyecto = destino?.project_id ?? estado.project_id
  salida.push(proyecto ? `Proyecto: ${destino?.name ?? proyecto} (${destino?.via ?? 'sesión'}).` : 'Sin proyecto: este repositorio no está vinculado y la clave no incluye tu cerebro personal.')
  if (estado.session_id) {
    salida.push(`session_id de Atlas para episode_save y session_end: ${estado.session_id}`)
    salida.push(`Busca con document_search antes de decidir. Guarda con episode_save en el momento en que haya ${DISPARADORES}.`)
    if (e.source === 'compact') salida.push('Se acaba de compactar la conversación: si quedó algo de eso sin guardar, guárdalo ahora con episode_save.')
  } else {
    salida.push('Clave de solo lectura: busca con document_search antes de decidir; con esta clave no se guarda nada.')
  }
  if (proyecto) {
    const c = await herramienta('context_get', { project_id: proyecto })
    salida.push(...lista('Fijado', c.pinned), ...lista('Estable', c.stable), ...lista('Últimos episodios', c.episodes), ...lista('Relacionado', c.neighbors))
    if (c.recent_trail.length) salida.push('### Tu rastro reciente aquí (privado)', ...c.recent_trail.map((t) => `- ${t.slice(0, 300)}`))
  }
  return salida.join('\n')
}

async function mensaje(e, estado) {
  const pedido = String(e.prompt ?? '').trim()
  if (!pedido) return ''
  if (estado?.session_id) await herramienta('trail_add', { session_id: estado.session_id, text: pedido })
  // Lo privado tampoco viaja en la búsqueda.
  const consulta = pedido.replace(/<private>[\s\S]*?<\/private>/gi, ' ').trim()
  if (!consulta) return ''
  const r = await herramienta('document_search', { q: consulta.slice(0, 500), limit: 3 })
  if (!r.results.length) return ''
  return ['De Atlas (puede servir para esta petición):', ...r.results.map((x) => `- [${x.type}] ${x.title} (${x.document_id}, ${x.project_name}): ${x.snippet.replace(/\s+/g, ' ').slice(0, 240)}`)].join('\n')
}

async function principal() {
  const evento = process.argv[2] ?? ''
  const e = await leerEntrada()
  if (!URL_BASE || !CLAVE || !e.session_id) return ''
  const estado = leerEstado(e.session_id)
  if (evento === 'session-start') return inicio(e)
  if (evento === 'user-prompt-submit') return mensaje(e, estado)
  if (!estado) return ''
  if (!estado.session_id) {
    // Clave de solo lectura: no hay sesión que guardar ni cerrar.
    if (evento === 'session-end') rmSync(archivoEstado(e.session_id), { force: true })
    return ''
  }
  const sid = estado.session_id
  // Lo que se copia sin el agente (compactar, subagente, cierre) va al rastro privado; al proyecto solo llega lo que el
  // agente guarda a propósito con episode_save (revisión B2, G1).
  if (evento === 'pre-compact') {
    await herramienta('trail_add', { session_id: sid, text: resumen(e, `Antes de compactar (${e.trigger ?? 'auto'}).`) })
    return ''
  }
  if (evento === 'subagent-stop') {
    const texto = String(e.last_assistant_message ?? '').trim()
    if (texto) await herramienta('trail_add', { session_id: sid, text: `Resultado del subagente ${e.agent_type || e.agent_id || ''}:\n${texto}`.slice(0, 4000) })
    return ''
  }
  if (evento === 'stop') {
    // Stop llega al final de cada respuesta (B4; revisión B3, m3): recuerda guardar solo si van 10 peticiones o más sin
    // ningún episode_save, como mucho una vez por cada tramo de 10, y nunca si ya continúa por un gancho.
    if (e.stop_hook_active) return ''
    const { peticiones, guardados } = sinGuardar(e.transcript_path)
    const tramo = Math.floor(peticiones / CADA_PETICIONES)
    const marca = `${guardados}:${tramo}`
    if (tramo < 1 || estado.avisado === marca) return ''
    guardarEstado(e.session_id, { ...estado, avisado: marca })
    return JSON.stringify({ decision: 'block', reason: `Llevas ${peticiones} peticiones sin guardar nada en Atlas. Si hubo ${DISPARADORES} que no guardaste, guárdalo ahora con episode_save (session_id ${sid}). Si no hay nada, termina sin más.` })
  }
  if (evento === 'session-end') {
    await herramienta('session_end', { session_id: sid, summary: resumen(e, `Sesión de Claude Code cerrada (${e.reason ?? 'other'}).`) })
    rmSync(archivoEstado(e.session_id), { force: true })
  }
  return ''
}

try {
  const texto = await principal()
  if (texto) process.stdout.write(`${texto}\n`)
} catch {
  // Atlas no responde o devolvió un error: el agente sigue sin él (D15.2).
}
process.exit(0)
