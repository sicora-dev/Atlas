// Clientes de prueba: un «navegador» (HTTP con cookie) y un «agente» (MCP por HTTP con clave Bearer).
// Hablan con la interfaz pública de la app mediante app.http.inject, sin abrir puertos.
import type { BrainApp, ErrorCode, McpToolName, McpTools } from '../../../src/dominio/tipos.js'

export interface Respuesta {
  status: number
  body: any // JSON ya leído; null si la respuesta no trae cuerpo
  texto: string // cuerpo tal cual, para comparar byte a byte
  setCookie: string // cabecera set-cookie unida, o ''
}

type Metodo = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

export class Navegador {
  cookie: string | null = null
  constructor(private readonly app: BrainApp) {}

  async pedir(method: Metodo, url: string, cuerpo?: unknown): Promise<Respuesta> {
    const headers: Record<string, string> = {}
    if (this.cookie) headers.cookie = this.cookie
    if (cuerpo !== undefined) headers['content-type'] = 'application/json'
    const r = await this.app.http.inject({ method, url, headers, payload: cuerpo === undefined ? undefined : JSON.stringify(cuerpo) })
    const sc = r.headers['set-cookie']
    const setCookie = Array.isArray(sc) ? sc.join('\n') : (sc ?? '')
    const m = /(?:^|\n)\s*cb_sesion=([^;]*)/.exec(setCookie)
    if (m) this.cookie = m[1] ? `cb_sesion=${m[1]}` : null
    let body: any = null
    try {
      body = r.body ? JSON.parse(r.body) : null
    } catch {
      body = null
    }
    return { status: r.statusCode, body, texto: r.body, setCookie }
  }
  get(url: string) {
    return this.pedir('GET', url)
  }
  post(url: string, cuerpo: unknown = {}) {
    return this.pedir('POST', url, cuerpo)
  }
  put(url: string, cuerpo: unknown) {
    return this.pedir('PUT', url, cuerpo)
  }
  patch(url: string, cuerpo: unknown) {
    return this.pedir('PATCH', url, cuerpo)
  }
  del(url: string, cuerpo?: unknown) {
    return this.pedir('DELETE', url, cuerpo)
  }
}

export type ResultadoHerramienta<N extends McpToolName> =
  | { ok: true; data: McpTools[N]['out'] }
  | { ok: false; error: ErrorCode | string; status: number }

/** Lee una respuesta MCP: JSON directo o SSE («data: {...}»). */
export function leerMensaje(texto: string): any {
  const t = texto.trim()
  if (t.startsWith('{') || t.startsWith('[')) return JSON.parse(t)
  const datos = t
    .split('\n')
    .filter((l) => l.startsWith('data:'))
    .map((l) => l.slice(5).trim())
  if (datos.length === 0) return null
  return JSON.parse(datos[datos.length - 1] as string)
}

export class Agente {
  private id = 0
  constructor(
    private readonly app: BrainApp,
    private readonly clave: string | null,
  ) {}

  async rpc(method: string, params: unknown): Promise<{ status: number; mensaje: any; texto: string }> {
    this.id += 1
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
    }
    if (method !== 'initialize') headers['mcp-protocol-version'] = '2025-06-18'
    if (this.clave) headers.authorization = `Bearer ${this.clave}`
    const r = await this.app.http.inject({
      method: 'POST',
      url: '/mcp',
      headers,
      payload: JSON.stringify({ jsonrpc: '2.0', id: this.id, method, params }),
    })
    let mensaje: any = null
    try {
      mensaje = r.body ? leerMensaje(r.body) : null
    } catch {
      mensaje = null
    }
    return { status: r.statusCode, mensaje, texto: r.body }
  }

  async inicializar(): Promise<{ status: number; result: any }> {
    const r = await this.rpc('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'prueba-aceptacion', version: '1.0.0' },
    })
    return { status: r.status, result: r.mensaje?.result ?? null }
  }

  async herramientas(): Promise<Array<{ name: string; description?: string }>> {
    const r = await this.rpc('tools/list', {})
    return r.mensaje?.result?.tools ?? []
  }

  async prompts(): Promise<Array<{ name: string }>> {
    const r = await this.rpc('prompts/list', {})
    return r.mensaje?.result?.prompts ?? []
  }

  async llamar<N extends McpToolName>(name: N, args: McpTools[N]['in']): Promise<ResultadoHerramienta<N>> {
    const r = await this.rpc('tools/call', { name, arguments: args })
    if (r.status !== 200) return { ok: false, error: r.mensaje?.error ?? `HTTP_${r.status}`, status: r.status }
    if (r.mensaje?.error) return { ok: false, error: `RPC_${r.mensaje.error.code}`, status: r.status }
    const res = r.mensaje?.result
    let datos: any = res?.structuredContent
    if (datos === undefined) {
      const texto = res?.content?.find((c: any) => c.type === 'text')?.text
      try {
        datos = texto ? JSON.parse(texto) : null
      } catch {
        datos = { error: texto }
      }
    }
    if (res?.isError) return { ok: false, error: datos?.error ?? 'ERROR', status: r.status }
    return { ok: true, data: datos }
  }
}
