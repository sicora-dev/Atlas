// Textos que el servidor MCP da al agente (D15.1, D16.1; PLAN-V1 §5.1 y §5.2): las instrucciones al conectarse,
// el «cuándo usarla» de cada herramienta y los prompts «cerrar_sesion» y «consolidar». Solo textos: sin lógica.
import type { McpToolName } from '../dominio/tipos.js'

/** Campo `instructions` de MCP: menos de 2.000 caracteres (lo comprueba E18). */
export const INSTRUCCIONES = `Este servidor es Atlas, la memoria compartida de tu equipo: guarda lo que no está en el código (decisiones y su porqué, preferencias de la persona, errores resueltos, intentos fallidos, contexto del cliente). Úsalo así:
1. Al empezar: si trabajas en un repositorio, llama a project_resolve con la salida de \`git remote get-url origin\`, luego a context_get con ese proyecto y a session_start. Lee el contexto antes de planificar.
2. Antes de decidir o de responder sobre algo del proyecto: document_search. Busca por palabras o por significado; no hace falta elegir.
3. En el momento, sin esperar al final: episode_save cuando haya una decisión, una corrección o preferencia de la persona, un error resuelto con su causa, un descubrimiento o un intento fallido. En la misma sesión, el mismo topic actualiza el episodio en vez de duplicarlo.
4. Nunca guardes claves, contraseñas ni datos personales que no hagan falta. Lo que vaya entre <private> y </private> no se guarda.
5. Cuando varios episodios digan lo mismo, propón una síntesis con consolidation_propose: una persona la confirma en la web.
6. Al terminar: session_end con objetivo, hecho, decidido y pendiente. Ese resumen queda solo en tu rastro privado: lo que deba saber el equipo, guárdalo antes con episode_save.
Si algo no existe o no puedes leerlo, la respuesta es la misma (NOT_FOUND): sigue sin ese dato. Si puedes leerlo pero no cambiarlo, la respuesta es FORBIDDEN.`

/** Descripción de cada herramienta: empieza siempre por «Cuándo usarla:» (E18). */
export const CUANDO: Record<McpToolName, string> = {
  project_list: 'Cuándo usarla: para saber qué proyectos puedes consultar con esta clave.',
  project_resolve:
    'Cuándo usarla: al empezar en un repositorio, con la salida de `git remote get-url origin`, para saber a qué proyecto pertenece; si no hay vínculo, devuelve tu cerebro personal.',
  document_search: 'Cuándo usarla: antes de decidir o responder sobre el proyecto, y cuando la persona mencione algo que pudo pasar antes.',
  document_get: 'Cuándo usarla: para leer entero un documento que salió en una búsqueda o en el contexto. Cuenta como uso.',
  graph_neighbors: 'Cuándo usarla: para ver de qué depende o con qué se relaciona un documento antes de cambiarlo.',
  association_suggest: 'Cuándo usarla: tras guardar algo importante, para ver documentos parecidos de otros proyectos; no crea enlaces.',
  context_get:
    'Cuándo usarla: al empezar o retomar una tarea, con el proyecto y el objetivo; trae lo fijado, lo estable, los últimos episodios, los vecinos y tu rastro reciente.',
  document_create: 'Cuándo usarla: para guardar conocimiento estable (hecho, decisión, guía, concepto) o una nota que no sea de esta sesión.',
  document_update: 'Cuándo usarla: para corregir un documento con su `revision_id` vigente; si da CONFLICT, vuelve a leerlo.',
  link_create: 'Cuándo usarla: cuando un documento depende de otro, es parte de otro, lo contradice o lo sustituye.',
  link_remove: 'Cuándo usarla: cuando un documento depende de otro, es parte de otro, lo contradice o lo sustituye.',
  memory_mark_used: 'Cuándo usarla: cuando un documento te haya servido de verdad para la tarea.',
  consolidation_propose:
    'Cuándo usarla: cuando 1 a 10 episodios del mismo proyecto enseñen lo mismo; propone un hecho, decisión, guía o concepto que una persona confirmará.',
  session_start: 'Cuándo usarla: al empezar, después de project_resolve; abre la sesión donde se guardan episodios y rastro.',
  episode_save:
    'Cuándo usarla: en el momento en que haya una decisión, corrección o preferencia, error resuelto, descubrimiento o intento fallido; en la misma sesión, mismo topic = se actualiza.',
  trail_add: 'Cuándo usarla: la llama el gancho o el plugin con cada petición de la persona; es privado.',
  session_end: 'Cuándo usarla: al cerrar, con el resumen final (objetivo, hecho, decidido, pendiente); queda en tu rastro privado, no en el proyecto.',
}

export interface PromptCerebro {
  nombre: 'cerrar_sesion' | 'consolidar'
  descripcion: string
  texto: string
}

/** Prompts MCP (D15.1). Sin argumentos: el agente ya tiene el session_id y el proyecto de su sesión. */
export const PROMPTS: PromptCerebro[] = [
  {
    nombre: 'cerrar_sesion',
    descripcion: 'Cierra la sesión de Atlas: guarda lo pendiente y deja el resumen final.',
    texto: `Vamos a cerrar la sesión de Atlas.
1. Si queda sin guardar alguna decisión, corrección o preferencia, error resuelto, descubrimiento o intento fallido, guárdalo ahora con episode_save.
2. Escribe un resumen breve con cuatro apartados: Objetivo, Hecho, Decidido y Pendiente.
3. Llama a session_end con el session_id de esta sesión y ese resumen en summary. Queda solo en tu rastro privado: lo que deba saber el equipo va en el paso 1.
No incluyas claves, contraseñas ni nada de lo que vaya entre <private> y </private>.`,
  },
  {
    nombre: 'consolidar',
    descripcion: 'Propone una síntesis (hecho, decisión, guía o concepto) a partir de episodios del mismo proyecto.',
    texto: `Vamos a consolidar la memoria de Atlas.
1. Busca con document_search, con types ["episodio"], en el proyecto de esta sesión, y lee con document_get los que traten el mismo asunto.
2. Si de 1 a 10 episodios del mismo proyecto enseñan lo mismo, redacta una síntesis de tipo hecho, decision, guia o concepto, con un título corto y un texto claro.
3. Llama a consolidation_propose con project_id, source_document_ids, type, title y body.
Una persona la confirmará o la descartará en la web: no la des por hecha.`,
  },
]
