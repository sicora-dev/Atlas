// Limpieza de lo que escribe un agente (revisión B2, I3 y m1): lo marcado <private> no se guarda nunca y lo que parece una
// clave se cambia por [oculto]. La web solo quita los <private>: lo demás lo escribe la persona a mano (encargo B3, 4).

/** Quita lo que va entre <private> y </private>; un <private> sin cerrar quita hasta el final. */
export function quitarPrivado(texto: string): string {
  return texto.replace(/<private>[\s\S]*?(?:<\/private>|$)/gi, '')
}

const OCULTO = '[oculto]'
/** Nombres de tipo que siguen a `password:` en código (`password: string`): no son una contraseña. */
const TIPO = /^(?:string|number|boolean|bigint|symbol|null|undefined|unknown|any|object|never|void|int|integer|str|bool|bytes|text|varchar|char|float|double|none|true|false)\b/i

/** Primer tramo de una ruta con puntos que sí es código (`req.body.password`, `process.env.DB_PASS`). Con otro primer tramo,
 *  `Correct.Horse` es una contraseña (B5; revisión B4, I1). */
const RECEPTOR = /^(?:req|res|request|process|user|config|env|os|self|this|ctx|options|settings|params)(?:\.[A-Za-z_]\w*)+[;,]?$/

/** ¿El valor de `password=`, `contraseña:` o `api_key:` parece un secreto? (B4, decisión 4.) Sí: un literal entre comillas, o
 *  una palabra sin espacios de 6 caracteres o más. No: un nombre de tipo o una expresión de código (variable `$X`, plantilla,
 *  llamada, índice o ruta con puntos que empieza por un receptor habitual, como `req.body.password`). */
function pareceSecreto(valor: string): boolean {
  if (/^(["']).+\1$/s.test(valor)) return true
  if (TIPO.test(valor)) return false
  if (/^[$<{[(]/.test(valor) || /[()[\]{}<>]/.test(valor)) return false
  if (RECEPTOR.test(valor)) return false
  return true // sin comillas, el patrón de ocultarClaves ya pide 6 caracteres o más
}

/** Cambia por [oculto] lo que parece una clave o una contraseña, sin estropear el texto técnico (B4, decisión 4): de una
 *  asignación, una URL o una cabecera solo se quita el valor. */
export function ocultarClaves(texto: string): string {
  return texto
    .replace(/-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z0-9 ]*PRIVATE KEY-----|$)/g, OCULTO)
    .replace(/\bcb_[A-Za-z0-9_-]{43}(?![A-Za-z0-9_-])/g, OCULTO)
    .replace(/\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}/g, OCULTO)
    .replace(/\bgithub_pat_[A-Za-z0-9_]{20,}/g, OCULTO)
    .replace(/\bAKIA[0-9A-Z]{16}\b/g, OCULTO)
    .replace(/\bsk-[A-Za-z0-9_-]{8,}/g, OCULTO)
    .replace(/\bsk_(?:live|test)_[A-Za-z0-9]{8,}/g, OCULTO)
    .replace(/\bxox[abps]-[A-Za-z0-9-]{10,}/g, OCULTO)
    // Contraseña dentro de una URL (postgres://usuario:…@host): solo la contraseña, hasta la última @ antes de la
    // primera / (una contraseña puede llevar @; B5, revisión B4, m5).
    .replace(/(\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@]+:)[^\s/]+@/gi, `$1${OCULTO}@`)
    .replace(/\b(Authorization:\s*Basic\s+)[A-Za-z0-9+/]+=*/gi, `$1${OCULTO}`)
    .replace(/\b(Bearer\s+)[A-Za-z0-9._~+/-]{20,}=*/g, `$1${OCULTO}`)
    // Variables de entorno, también en YAML o en un compose: PGPASSWORD=…, DB_PASSWORD=…, POSTGRES_PASSWORD: … (B5, m5).
    // Una referencia ${VAR} del compose no es un secreto y se queda.
    .replace(/\b([A-Z0-9_]*PASSWORD)(=|:[ \t]+)(?!\$\{)("[^"\n]*"|'[^'\n]*'|\S+)/g, `$1$2${OCULTO}`)
    // JSON o YAML con la clave entre comillas: "password": "…", "api_key": "…"
    .replace(/(["'])(password|passwd|contraseña|api[_-]?key)\1(\s*:\s*)(["'])[^"'\n]*\4/gi, `$1$2$1$3$4${OCULTO}$4`)
    // Con tipo y un literal: password: str = "…", const password: string = '…' (B5, m5)
    .replace(/\b(password|passwd|contraseña|api[_-]?key)(\s*:\s*[A-Za-z_][^=\n"']{0,40}?\s*=\s*)("[^"\n]*"|'[^'\n]*')/gi, `$1$2${OCULTO}`)
    .replace(/\b(password|passwd|contraseña|api[_-]?key)(\s*[=:]\s*)("[^"\n]+"|'[^'\n]+'|[^\s"'`]{6,})/gi, (todo, nombre: string, signo: string, valor: string) =>
      pareceSecreto(valor) ? `${nombre}${signo}${OCULTO}` : todo,
    )
}

/** Texto de un documento escrito por un agente: sin <private> ni claves; respeta saltos de línea y sangrías. */
export function limpiarDocumento(texto: string): string {
  return ocultarClaves(quitarPrivado(texto)).trim()
}

/** Rastro y episodios (PLAN-V1 §5.2): como limpiarDocumento y, además, junta los espacios seguidos. */
export function limpiar(texto: string): string {
  return ocultarClaves(quitarPrivado(texto))
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
}

/** Etiquetas escritas por un agente: limpias y sin las que se quedan vacías. */
export function limpiarEtiquetas(tags: string[] | undefined): string[] | undefined {
  return tags?.map(limpiar).filter((t) => t.length > 0)
}
