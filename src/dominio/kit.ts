// Kit de conexión (D15.4): los pasos que la pantalla «Conectar agentes» enseña para Hermes y para Claude Code, con
// las órdenes reales y la dirección de esta instalación. La clave nunca va en un archivo compartido: se lee del entorno.
// Fuentes: https://code.claude.com/docs/en/mcp (--header, ${VAR} en headers), https://code.claude.com/docs/en/hooks,
// https://hermes-agent.nousresearch.com/docs/user-guide/features/mcp (hermes mcp add, headers; «/reload mcp» pide
// confirmación) y docs/plan/prueba-real/RESULTADO-B4.md (B3 y F-B1: tras cambiar el .env, el gateway vuelve a conectar solo
// en 30 s o menos, también con hermes chat -q) y
// https://hermes-agent.nousresearch.com/docs/user-guide/features/plugins (hermes plugins enable).

/** Un paso del kit (web/src/api/tipos.ts → ConnectionStep). */
export interface PasoKit {
  title: string
  explanation: string
  code: string
  where?: string
}
export type ClienteKit = 'hermes' | 'claude_code'

export const TEXTO_AGENTS = `## Atlas
Usa Atlas (servidor MCP «atlas»): busca antes de decidir y guarda las decisiones en el momento.
Al cerrar, usa el prompt cerrar_sesion.`

export function kitConexion(cliente: ClienteKit, origen: string): PasoKit[] {
  const o = origen.replace(/\/+$/, '')
  if (cliente === 'claude_code') {
    return [
      {
        title: 'Conecta Claude Code a Atlas',
        explanation: 'Guarda tu clave en tu equipo (en tu ~/.zshrc o ~/.bashrc) y añade Atlas solo para tu usuario. La clave no queda escrita en ningún archivo del proyecto: Claude Code la lee del entorno al conectar.',
        code: `export ATLAS_URL="${o}"\nexport ATLAS_CLAVE="pega-aquí-tu-clave"\nclaude mcp add --transport http --scope user atlas ${o}/mcp --header 'Authorization: Bearer \${ATLAS_CLAVE}'`,
      },
      {
        title: 'Activa el recuerdo automático',
        explanation: 'Descarga el gancho y añade el bloque «hooks» a tu configuración. Al empezar trae el contexto del proyecto, en cada mensaje lo relevante, guarda un resumen al compactar y al terminar, y si Atlas no responde no pasa nada.',
        where: '~/.claude/settings.json',
        code: `mkdir -p ~/.claude/atlas && curl -fsS ${o}/kit/claude-code/atlas-gancho.mjs -o ~/.claude/atlas/atlas-gancho.mjs\n# Después copia en ~/.claude/settings.json el bloque «hooks» de:\ncurl -fsS ${o}/kit/claude-code/hooks.json`,
      },
      {
        title: 'Dile al agente que lo use',
        explanation: 'Pega estas líneas en el CLAUDE.md del proyecto. No llevan la clave.',
        where: 'CLAUDE.md',
        code: TEXTO_AGENTS,
      },
      {
        title: 'Comprueba que funciona',
        explanation: 'Abre Claude Code en la carpeta de un repositorio vinculado a un proyecto y pregúntale por él. Si responde con cosas de Atlas, ya está.',
        code: '¿Qué sabe Atlas de este proyecto?',
      },
    ]
  }
  return [
    {
      title: 'Conecta Hermes a Atlas',
      explanation: 'Cuando Hermes pregunte si el servidor necesita autenticación, responde que sí y pega tu clave: la guarda en ~/.hermes/.env como MCP_ATLAS_API_KEY y en config.yaml solo queda una referencia. Si un día cambias la clave (por ejemplo, por una de solo lectura): revoca la vieja en esta web y pon la nueva en MCP_ATLAS_API_KEY de ~/.hermes/.env. Espera 30 segundos: Hermes vuelve a conectar solo con la nueva, sin reiniciar el gateway. Si tienes una conversación de Hermes abierta, también puedes escribir en ella /reload mcp now (si pregunta, elige «Approve Once»).',
      code: `hermes mcp add atlas --url ${o}/mcp`,
    },
    {
      title: 'Activa el recuerdo automático',
      explanation: 'Instala el plugin «atlas». No sustituye a tu proveedor de memoria (Hermes solo admite uno): funciona a su lado con hooks. Trae el contexto en cada mensaje y guarda episodios, rastro y el cierre de la sesión.',
      where: '~/.hermes/plugins/atlas/',
      code: `mkdir -p ~/.hermes/plugins/atlas\ncurl -fsS ${o}/kit/hermes/atlas/__init__.py -o ~/.hermes/plugins/atlas/__init__.py\ncurl -fsS ${o}/kit/hermes/atlas/plugin.yaml -o ~/.hermes/plugins/atlas/plugin.yaml\necho 'ATLAS_URL=${o}' >> ~/.hermes/.env\nhermes plugins enable atlas`,
    },
    {
      title: 'Dile al agente que lo use',
      explanation: 'Pega estas líneas en el AGENTS.md del proyecto. No llevan la clave.',
      where: 'AGENTS.md',
      code: TEXTO_AGENTS,
    },
    {
      title: 'Comprueba que funciona',
      explanation: 'Abre una sesión nueva de Hermes en la carpeta de un repositorio vinculado y pregúntale por el proyecto. Si responde con cosas de Atlas, ya está.',
      code: '¿Qué sabe Atlas de este proyecto?',
    },
  ]
}
