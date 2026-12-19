// Error de dominio con su código del contrato (tipos.ts). Las rutas web lo pasan a HTTP y MCP a `isError`.
import type { ErrorCode } from './tipos.js'

export class ErrorApi extends Error {
  /** Texto en llano para quien hace la acción: va en `message` del cuerpo HTTP (ErrorBody). Nunca lleva datos de otra persona. */
  readonly mensaje?: string

  constructor(
    readonly code: ErrorCode,
    texto?: string,
  ) {
    super(texto ?? code)
    if (texto !== undefined) this.mensaje = texto
  }
}

/** Código de PostgreSQL de un error, si lo tiene (23505 = valor único repetido). */
export function codigoPg(error: unknown): string | undefined {
  return typeof error === 'object' && error !== null && 'code' in error ? String((error as { code: unknown }).code) : undefined
}
