<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/banner-dark.png">
    <img src=".github/assets/banner-light.png" alt="Atlas">
  </picture>
</p>

<p align="center"><strong>Memoria compartida para tu equipo y sus agentes de IA</strong></p>

<p align="center">
  <a href="README.md">English</a> · <b>Español</b> · <a href="README.fr.md">Français</a> · <a href="README.ru.md">Русский</a> · <a href="README.zh-CN.md">中文</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="Licencia: MIT">
  <img src="https://img.shields.io/badge/MCP-HTTP-6f42c1.svg" alt="MCP por HTTP">
  <img src="https://img.shields.io/badge/self--hosted-yes-2ea44f.svg" alt="Autoalojado">
  <img src="https://img.shields.io/badge/Node-26-339933.svg?logo=nodedotjs&logoColor=white" alt="Node 26">
  <img src="https://img.shields.io/badge/PostgreSQL-pgvector-4169E1.svg?logo=postgresql&logoColor=white" alt="PostgreSQL + pgvector">
  <img src="https://img.shields.io/badge/Ollama-bge--m3-000000.svg?logo=ollama&logoColor=white" alt="Ollama con bge-m3">
</p>

## Contenido

- [Qué es Atlas](#what-is-atlas)
- [Funciones](#features)
- [Capturas](#screenshots)
- [Cómo funciona](#how-it-works)
- [Inicio rápido con Docker Compose](#quick-start)
- [Conectar tus agentes](#connect-agents)
- [Referencia MCP](#mcp-reference)
- [Ejemplos](#examples)
- [Configuración](#configuration)
- [Privacidad y seguridad](#privacy-security)
- [El modelo de memoria](#memory-model)
- [Desarrollo](#development)
- [Límites conocidos y hoja de ruta](#limits-roadmap)
- [Agradecimientos](#acknowledgements)
- [Licencia](#license)

<a id="what-is-atlas"></a>
## Qué es Atlas

Atlas es una memoria que se instala en un servidor propio y se comparte con el equipo y con sus agentes de IA. Tiene una web para las personas y un servidor MCP para los agentes: cada persona conecta los suyos (Claude Code, Hermes o cualquier cliente MCP) y todos trabajan con el mismo contexto. El conocimiento vive en documentos tipados y enlazados dentro de proyectos, con permisos por proyecto y por documento, y con un cerebro personal privado para cada persona.

**Por qué existe.** Cada sesión de un agente empieza de cero. Las decisiones, los errores resueltos, los intentos fallidos y las preferencias de la gente se pierden entre sesiones y entre personas. Atlas guarda ese conocimiento en un solo sitio, se lo devuelve al agente antes de planificar y guarda lo nuevo en el momento en que aparece, sin que nadie tenga que acordarse.

<a id="features"></a>
## Funciones

**Equipo y permisos**
- Cuentas solo por invitación: enlaces de un solo uso que caducan a las 72 horas. La primera cuenta de administración se crea desde la consola del servidor.
- Un cerebro personal privado por cuenta. Nadie más puede leerlo, tampoco la administración.
- Proyectos compartidos para leer o para escribir; documentos sueltos compartidos con una persona; documentos publicados para todas las cuentas activas.
- Cada petición comprueba el acceso en la base de datos: quitar un permiso o revocar una clave vale desde la llamada siguiente.

**Documentos y grafo**
- Seis tipos de documento: `episodio`, `nota`, `hecho`, `decision`, `guia` y `concepto`.
- Enlaces con tipo, también entre proyectos: `relaciona`, `depende_de`, `parte_de`, `contradice`, `sustituye` y `se_basa_en`.
- Un grafo interactivo de todo lo que puedes leer (hasta 500 nodos y 2.000 enlaces por vista).
- Revisiones con detección de conflictos y sugerencias entre proyectos que explican por qué dos documentos parecen relacionados.

**Memoria**
- Búsqueda híbrida: palabras + significado (bge-m3 en Ollama) + tu propio historial de uso, mezclados con Reciprocal Rank Fusion.
- Olvido con refuerzo (ACT-R): lo que usas sube y lo que no usas baja. Nada se oculta ni se borra.
- Activación de vecinos: cuando un agente carga el contexto, los documentos enlazados con los más relevantes vienen con ellos.
- Consolidación: los agentes proponen un hecho, una decisión, una guía o un concepto a partir de 1 a 10 episodios; una persona lo confirma.

**Agentes**
- Servidor MCP en `/mcp` con 17 herramientas, 2 prompts e instrucciones que le dicen al agente cuándo buscar y cuándo guardar.
- Claves personales limitadas a los proyectos que elijas, de solo lectura o de lectura y escritura.
- Ganchos para Claude Code y un plugin para Hermes: contexto al empezar, documentos relevantes en cada mensaje y una red de seguridad al compactar, al terminar un subagente y al cerrar la sesión.
- Si Atlas no responde, el agente sigue sin él.

**Autoalojado**
- Una sola imagen Docker con el servidor, la web y el kit de los agentes. Compose con `app`, `db` y `ollama`.
- Los embeddings se calculan en tu propio Ollama: no se llama a ningún servicio de IA de terceros.
- Las migraciones de la base se aplican al arrancar. Para desarrollar, PGlite sustituye a PostgreSQL: no hace falta Docker.

<a id="screenshots"></a>
## Capturas

> La interfaz web está hoy en español.

| | |
|---|---|
| <img src=".github/assets/screenshots/home.png" alt="Inicio" width="100%"><br>**Inicio** · tu cerebro personal, tus proyectos y lo que te han compartido | <img src=".github/assets/screenshots/graph.png" alt="Grafo" width="100%"><br>**Grafo** · documentos y enlaces con tipo entre proyectos |
| <img src=".github/assets/screenshots/document.png" alt="Documento" width="100%"><br>**Documento** · enlaces, fuentes y sugerencias | <img src=".github/assets/screenshots/search.png" alt="Buscar" width="100%"><br>**Buscar** · palabras y significado en una sola caja |
| <img src=".github/assets/screenshots/agents.png" alt="Conectar agentes" width="100%"><br>**Conectar agentes** · claves y pasos para copiar y pegar | <img src=".github/assets/screenshots/inbox.png" alt="Propuestas" width="100%"><br>**Propuestas** · síntesis que proponen los agentes |
| <img src=".github/assets/screenshots/sessions.png" alt="Sesiones de tus agentes" width="100%"><br>**Sesiones de tus agentes** · lo que les pediste; solo lo ves tú | <img src=".github/assets/screenshots/mobile.png" alt="Móvil" width="100%"><br>**Móvil** · la misma web en el teléfono |

<a id="how-it-works"></a>
## Cómo funciona

### Arquitectura

```mermaid
flowchart LR
  subgraph clients["Equipos de tu gente"]
    CC["Claude Code<br/>+ ganchos de Atlas"]
    HE["Hermes<br/>+ plugin atlas"]
    OT["Otros clientes MCP"]
    BR["Navegador"]
  end
  subgraph server["Tu servidor"]
    APP["Servidor Atlas (Fastify)<br/>/mcp · /api · /kit · web"]
    DB[("PostgreSQL + pgvector")]
    OL["Ollama · bge-m3"]
  end
  CC -->|"MCP por HTTP · clave Bearer"| APP
  HE -->|"MCP por HTTP · clave Bearer"| APP
  OT -->|"MCP por HTTP · clave Bearer"| APP
  BR -->|"HTTPS · cookie de sesión"| APP
  APP --> DB
  APP -->|"embeddings"| OL
```

### Cuándo se guarda

El agente guarda un episodio en el momento en que pasa algo que merece la pena. Los ganchos y el plugin añaden una red de seguridad que no depende de que el agente se acuerde.

```mermaid
sequenceDiagram
  actor P as Persona
  participant A as Agente
  participant H as Gancho o plugin
  participant S as Atlas
  H->>S: project_resolve, session_start, context_get
  S-->>H: fijado, estable, últimos episodios, vecinos
  H-->>A: contexto al empezar la sesión
  P->>A: petición
  H->>S: trail_add (rastro privado)
  H->>S: document_search (los 3 primeros)
  H-->>A: documentos relevantes
  A->>S: episode_save cuando hay una decisión, corrección, error resuelto, descubrimiento o intento fallido
  Note over S: Los episodios van al proyecto vinculado al repositorio<br/>o al cerebro personal
  H->>S: trail_add al compactar y al terminar un subagente
  H->>S: session_end con un resumen al cerrar la sesión
  Note over S: Las peticiones y los resúmenes se quedan en el rastro privado,<br/>nunca en un proyecto
```

### Permisos

```mermaid
flowchart TD
  ACC["Cuenta<br/>(solo por invitación)"]
  ACC --> PB["Cerebro personal<br/>solo su titular, no se comparte,<br/>tampoco con la administración"]
  ACC --> PR["Proyecto<br/>titular + permisos de lectura o escritura"]
  PR --> DOC["Documento<br/>hereda el acceso del proyecto,<br/>o tiene sus propios permisos,<br/>o es público para todas las cuentas"]
  ACC --> KEY["Clave del agente<br/>proyectos elegidos + lectura o escritura"]
  KEY -.->|"nunca más de lo que la cuenta puede leer"| PR
```

### Búsqueda

```mermaid
flowchart LR
  Q["Consulta"] --> VIS["Solo los documentos<br/>que puede ver quien busca"]
  VIS --> W["Palabras<br/>texto completo de PostgreSQL"]
  VIS --> M["Significado<br/>coseno de bge-m3"]
  W --> ACT["Activación<br/>ACT-R de quien busca"]
  M --> ACT
  W --> RRF["RRF<br/>suma de 1/(60 + puesto)"]
  M --> RRF
  ACT --> RRF
  RRF --> R["Resultados<br/>lo fijado primero"]
```

<a id="quick-start"></a>
## Inicio rápido con Docker Compose

> Probado de punta a punta con Docker Compose en una máquina limpia: compilación, comprobación de salud, cuenta de administración, MCP (17 herramientas), vectores en pgvector y búsqueda por significado. El despliegue en Coolify aún no se ha probado; si algo falla, abre una incidencia.

Necesitas Docker con Compose, sitio para el modelo de embeddings (unos 1,2 GB) y, para usarlo de verdad, un dominio con HTTPS (las cookies de sesión son `Secure`).

**1. Descarga el código y crea el `.env`.** `compose.yaml` está escrito para Coolify, que genera `SERVICE_PASSWORD_POSTGRES` por su cuenta. Con `docker compose` a secas, ponla tú:

```bash
git clone https://github.com/sicora-dev/Atlas.git
cd Atlas
cat > .env <<'EOF'
# La dirección que usan las personas y los agentes, sin barra al final
PUBLIC_ORIGIN=http://localhost:3000
# Contraseña de la base (Coolify la genera; aquí, cualquier cadena larga y aleatoria)
SERVICE_PASSWORD_POSTGRES=replace-with-a-long-random-string
EOF
```

**2. Publica el puerto.** El Compose solo hace `expose` del puerto 3000, porque delante va el proxy de Coolify. Para llegar a la app directamente, añade un `compose.override.yaml` (Docker Compose lo combina solo):

```yaml
services:
  app:
    ports:
      - "127.0.0.1:3000:3000"
```

**3. Arráncalo.**

```bash
docker compose up -d --build
curl http://localhost:3000/api/salud    # → {"ok":true}
```

La primera vez, `ollama` descarga `bge-m3:567m` (unos 1,2 GB). Mientras tanto Atlas ya guarda y busca por palabras; lo que se guarde en ese rato se indexa por significado en cuanto el modelo responde (el servidor lo reintenta cada minuto).

**4. Crea la primera cuenta de administración** (una sola vez y desde la consola; no hay alta abierta). La contraseña se pide sin que se vea:

```bash
docker compose exec app node dist/src/consola.js crear-admin --email you@example.com --nombre "Your Name"
```

Sale `Cuenta de administración creada: you@example.com`. Abre `PUBLIC_ORIGIN` en el navegador, entra e invita al equipo desde **Administración** (cada enlace de invitación sirve una vez y caduca a las 72 horas). Si alguien olvida su contraseña:

```bash
docker compose exec app node dist/src/consola.js enlace-contrasena --email you@example.com
```

**Copias de seguridad.** Todo lo importante está en el volumen `atlas-db`:

```bash
docker compose exec db pg_dump -U atlas -d atlas -Fc -f /tmp/atlas.dump
docker compose cp db:/tmp/atlas.dump ./atlas.dump
```

### Despliegue en Coolify

1. **New Resource** → tu copia de este repositorio → **Docker Compose**, con `compose.yaml`.
2. En **Environment Variables**, pon `PUBLIC_ORIGIN` (por ejemplo `https://atlas.example.com`, sin barra al final). No toques `SERVICE_PASSWORD_POSTGRES`: la genera Coolify.
3. En **Domains**, da al servicio `app` ese mismo dominio con el puerto interno **3000**. `db` y `ollama` no llevan dominio.
4. **Deploy**. Comprueba que los logs de `app` dicen `Atlas escucha en …` y que `https://atlas.example.com/api/salud` responde `{"ok":true}`.
5. En la **Terminal** del servicio `app`: `node dist/src/consola.js crear-admin --email you@example.com --nombre "Your Name"`.

Para actualizar, **Redeploy**: las migraciones se aplican al arrancar.

<a id="connect-agents"></a>
## Conectar tus agentes

Cada persona crea una clave en la web, en **Conectar agentes**: un nombre, los proyectos que puede usar y si es de solo lectura o de lectura y escritura. La clave (`cb_` seguido de 43 caracteres) se enseña una sola vez. Esa misma pantalla da las órdenes de abajo con la dirección de tu servidor ya puesta.

Para que el agente sepa en qué proyecto está, vincula cada proyecto a su repositorio en la web (la dirección que da `git remote get-url origin`). Fuera de un repositorio vinculado, el agente usa el cerebro personal.

### Claude Code

```bash
# 1. En ~/.zshrc o ~/.bashrc: la clave se queda en tu entorno, nunca en un archivo del proyecto
export ATLAS_URL="https://atlas.example.com"
export ATLAS_CLAVE="paste-your-key-here"
claude mcp add --transport http --scope user atlas https://atlas.example.com/mcp --header 'Authorization: Bearer ${ATLAS_CLAVE}'

# 2. Recuerdo automático: descarga el gancho y copia el bloque «hooks» en ~/.claude/settings.json
mkdir -p ~/.claude/atlas && curl -fsS https://atlas.example.com/kit/claude-code/atlas-gancho.mjs -o ~/.claude/atlas/atlas-gancho.mjs
curl -fsS https://atlas.example.com/kit/claude-code/hooks.json
```

Las comillas simples importan: Claude Code expande `${ATLAS_CLAVE}` al conectar. El gancho (Node 22 o más, sin dependencias) actúa en estos eventos:

| Evento | Qué hace |
|---|---|
| `SessionStart` (`startup`, `resume`, `clear`, `compact`) | Resuelve el proyecto a partir del repositorio, abre una sesión e inyecta su contexto |
| `UserPromptSubmit` | Apunta la petición en tu rastro privado y añade los 3 documentos más relevantes |
| `PreCompact` | Guarda un resumen en tu rastro privado antes de compactar |
| `SubagentStop` | Guarda el resultado del subagente en tu rastro privado |
| `Stop` | Tras 10 peticiones sin ningún `episode_save`, recuerda una vez al agente que guarde lo que falte |
| `SessionEnd` | Cierra la sesión con un resumen en tu rastro privado |

Todo el gancho tiene 3 segundos. Si Atlas no responde, sale sin decir nada y espera 60 segundos antes de volver a intentarlo.

**3. Dile al agente que lo use.** Pega esto en el `CLAUDE.md` del proyecto (no lleva la clave):

```markdown
## Atlas
Usa Atlas (servidor MCP «atlas»): busca antes de decidir y guarda las decisiones en el momento.
Al cerrar, usa el prompt cerrar_sesion.
```

**4. Compruébalo.** Abre Claude Code en un repositorio vinculado y pregunta: *«¿Qué sabe Atlas de este proyecto?»*

### Hermes

```bash
# 1. Servidor MCP: cuando pregunte por la autenticación, responde que sí y pega tu clave.
#    Hermes la guarda en ~/.hermes/.env como MCP_ATLAS_API_KEY.
hermes mcp add atlas --url https://atlas.example.com/mcp

# 2. Recuerdo automático: el plugin «atlas»
mkdir -p ~/.hermes/plugins/atlas
curl -fsS https://atlas.example.com/kit/hermes/atlas/__init__.py -o ~/.hermes/plugins/atlas/__init__.py
curl -fsS https://atlas.example.com/kit/hermes/atlas/plugin.yaml -o ~/.hermes/plugins/atlas/plugin.yaml
echo 'ATLAS_URL=https://atlas.example.com' >> ~/.hermes/.env
hermes plugins enable atlas
```

El plugin no sustituye a tu proveedor de memoria (Hermes solo admite uno): es un plugin independiente que funciona a su lado con los hooks `pre_llm_call`, `post_llm_call`, `subagent_stop`, `post_compaction` y `on_session_finalize`. Cada hook tiene 2 segundos. Pega el mismo texto de arriba en el `AGENTS.md` del proyecto.

Para cambiar la clave (por ejemplo, por una de solo lectura), revoca la vieja en la web y cambia `MCP_ATLAS_API_KEY` en `~/.hermes/.env`. Hermes vuelve a conectar con la nueva en 30 segundos o menos, sin reiniciar el gateway.

### Cualquier cliente MCP

- URL: `https://atlas.example.com/mcp` (Streamable HTTP, sin estado)
- Cabecera: `Authorization: Bearer <tu clave>`
- Se rechazan los navegadores de otro origen: si llega una cabecera `Origin`, tiene que ser igual a `PUBLIC_ORIGIN`.

```bash
curl -s https://atlas.example.com/mcp \
  -H "Authorization: Bearer $ATLAS_CLAVE" \
  -H 'content-type: application/json' \
  -H 'accept: application/json, text/event-stream' \
  -H 'mcp-protocol-version: 2025-06-18' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

<a id="mcp-reference"></a>
## Referencia MCP

Al conectarse, el servidor manda unas `instructions` (menos de 2.000 caracteres) que explican al agente cómo trabajar: resolver el proyecto, leer el contexto, buscar antes de decidir, guardar en el momento, no guardar nunca secretos, proponer síntesis y cerrar la sesión. La descripción de cada herramienta empieza por *«Cuándo usarla:»*. Los textos para el agente están en español.

<details>
<summary><b>Herramientas (17)</b></summary>

| Herramienta | Acceso | Qué hace | Cuándo la usa el agente |
|---|---|---|---|
| `project_list` | lectura | Lista los proyectos que esta clave puede leer, con tu nivel de acceso | Para saber qué proyectos tiene a mano |
| `project_resolve` | lectura | Asocia una URL de `git remote` a un proyecto; si no hay vínculo, el cerebro personal | Al empezar una sesión en un repositorio |
| `document_search` | lectura | Búsqueda híbrida con filtros por proyecto y tipo; paginada (`limit` de 1 a 50, 20 por defecto) | Antes de decidir o de responder, y cuando la persona menciona algo de antes |
| `document_get` | lectura | Lee un documento entero con sus fuentes; cuenta como uso | Para leer algo que salió en una búsqueda o en el contexto |
| `graph_neighbors` | lectura | Lista los enlaces de un documento, con filtro por tipo de enlace | Antes de cambiar un documento, para ver qué depende de él |
| `association_suggest` | lectura | Hasta 5 documentos parecidos de otros proyectos, con el motivo; no crea enlaces | Después de guardar algo importante |
| `context_get` | lectura | Lo fijado, lo estable, los últimos episodios, los vecinos y tu rastro privado reciente de un proyecto | Al empezar o retomar una tarea |
| `document_create` | escritura | Crea un documento de cualquier tipo | Para guardar conocimiento estable o una nota que no es de esta sesión |
| `document_update` | escritura | Edita título, texto o etiquetas sobre el `revision_id` vigente (`CONFLICT` si cambió) | Para corregir un documento |
| `link_create` | escritura | Crea un enlace con tipo entre dos documentos | Cuando un documento depende de otro, es parte de otro, lo contradice o lo sustituye |
| `link_remove` | escritura | Quita un enlace con tipo | Cuando un enlace deja de ser cierto |
| `memory_mark_used` | escritura | Apunta un uso (sube su activación para ti) | Cuando un documento le ha servido de verdad |
| `consolidation_propose` | escritura | Propone un hecho, decisión, guía o concepto a partir de 1 a 10 episodios de un proyecto | Cuando varios episodios enseñan lo mismo |
| `session_start` | escritura | Abre una sesión y decide dónde se guardan los episodios | Al empezar, después de `project_resolve` |
| `episode_save` | escritura | Guarda un episodio; el mismo `topic` en la misma sesión lo actualiza | En el momento en que hay una decisión, corrección, preferencia, error resuelto, descubrimiento o intento fallido |
| `trail_add` | escritura | Añade texto a tu rastro privado | La llaman el gancho o el plugin con cada petición |
| `session_end` | escritura | Cierra la sesión; el resumen va a tu rastro privado | Al terminar la sesión |

Una clave de solo lectura no ve las herramientas de escritura en `tools/list`, y si llama a una recibe `FORBIDDEN`. Los errores llegan con `isError` y `{"error": "NOT_FOUND" | "FORBIDDEN" | "CONFLICT" | "INVALID" | "INTERNAL"}`. Lo que no puedes leer responde exactamente igual que lo que no existe (`NOT_FOUND`).

</details>

<details>
<summary><b>Prompts (2) y recursos</b></summary>

| Prompt | Qué hace |
|---|---|
| `cerrar_sesion` | Cierra la sesión: guarda con `episode_save` lo pendiente y llama a `session_end` con Objetivo, Hecho, Decidido y Pendiente |
| `consolidar` | Consolida: busca episodios y, si de 1 a 10 enseñan lo mismo, llama a `consolidation_propose` |

El servidor no expone recursos MCP.

</details>

<a id="examples"></a>
## Ejemplos

Todos los datos de abajo son inventados.

### Un agente que ya conoce el proyecto

Ana abre Claude Code en `acme/checkout`. Antes de que escriba nada, el gancho `SessionStart` inyecta esto (salida literal):

```text
## Atlas (memoria compartida del equipo)
Proyecto: Checkout (repositorio).
session_id de Atlas para episode_save y session_end: 084aa7b9-3cb1-47b9-9a8b-cb6ad8a16e01
Busca con document_search antes de decidir. Guarda con episode_save en el momento en que haya una decisión, una corrección o preferencia de la persona, un error resuelto con su causa, un descubrimiento o un intento fallido.
### Estable
- [guia] Deploying checkout (5aed5137-…): Run migrations first, then deploy the API, then the web. Never deploy on Fridays after 15:00.
### Últimos episodios
- [episodio] Stripe webhooks: idempotency key per event (77429b3c-…): Decision: store Stripe event.id in processed_events (unique index) and skip duplicates. …
```

> **Ana:** Añade reintentos al manejador de webhooks de Stripe.
>
> **Agente:** La semana pasada el equipo decidió quitar los eventos duplicados de Stripe por `event.id` en `processed_events`, y descartó bloquear por `order_id` porque se quedaba en interbloqueo con carga. Añado los reintentos sobre esa tabla, sin bloqueo, y mantengo el índice único como protección.
>
> *(…el agente lo implementa y luego llama a `episode_save` con el topic `stripe-webhook-retries`)*

Bruno, que puede leer el proyecto, recibe el mismo contexto en su propia sesión a la mañana siguiente.

### `episode_save`

```json
{
  "jsonrpc": "2.0",
  "id": 2,
  "method": "tools/call",
  "params": {
    "name": "episode_save",
    "arguments": {
      "session_id": "178838be-0b7f-4a33-9efc-4379a22a4a3f",
      "topic": "stripe-webhook-retries",
      "title": "Stripe webhooks: idempotency key per event",
      "body": "Decision: store Stripe event.id in processed_events (unique index) and skip duplicates. Why: Stripe retries webhooks for up to 3 days; two staging orders were charged twice. Rejected: locking by order_id, which deadlocked under load.",
      "tags": ["stripe", "webhooks"]
    }
  }
}
```

Resultado (`structuredContent`). Si se vuelve a llamar con el mismo `topic` en la misma sesión, se actualiza el mismo documento y devuelve `"created": false`:

```json
{ "document_id": "77429b3c-b900-413e-b4f5-0db6bb0a4564", "revision_id": "8a360086-1c8b-47aa-85be-61511d244aa5", "created": true }
```

### `document_search`

```json
{ "name": "document_search", "arguments": { "q": "why are customers charged twice?", "limit": 3 } }
```

```json
{
  "results": [
    {
      "document_id": "77429b3c-b900-413e-b4f5-0db6bb0a4564",
      "project_id": "532514cb-ec7d-4225-a18a-f7750cbdaae9",
      "project_name": "Checkout",
      "type": "episodio",
      "title": "Stripe webhooks: idempotency key per event",
      "snippet": "Decision: store Stripe event.id in processed_events (unique index) and skip duplicates. Why: Stripe retries webhooks for up to 3 days; two staging orders were charged twice. …",
      "match": "ambos"
    },
    {
      "document_id": "5aed5137-cb9b-4c4d-a1f0-0a81a90020f8",
      "project_id": "532514cb-ec7d-4225-a18a-f7750cbdaae9",
      "project_name": "Checkout",
      "type": "guia",
      "title": "Deploying checkout",
      "snippet": "Run migrations first, then deploy the API, then the web. Never deploy on Fridays after 15:00.",
      "match": "significado"
    }
  ],
  "next_cursor": null
}
```

`match` dice qué lista encontró el documento: `palabras`, `significado` o `ambos`.

<a id="configuration"></a>
## Configuración

<details>
<summary><b>Servidor</b></summary>

| Variable | Por defecto | Descripción |
|---|---|---|
| `PUBLIC_ORIGIN` | — (obligatoria) | Dirección pública, `http(s)://host[:puerto]`, sin barra al final. Se usa en los enlaces de invitación, en el kit de los agentes y para comprobar el `Origin` de `/mcp` |
| `DATABASE_URL` | — | PostgreSQL con pgvector. Hace falta esta o `PGLITE_DIR` |
| `PGLITE_DIR` | — | Carpeta de datos de PGlite (desarrollo). Su carpeta madre tiene que existir |
| `PORT` | `3000` | Puerto HTTP |
| `HOST` | `0.0.0.0` | Dirección en la que escucha |
| `OLLAMA_URL` | `http://127.0.0.1:11434` | Servidor Ollama para los embeddings (`http://ollama:11434` en el Compose) |
| `SERVICE_PASSWORD_POSTGRES` | la genera Coolify | Contraseña de la base que usa `compose.yaml`; con `docker compose` a secas, va en el `.env` |

Fijo en el código, no se configura: el modelo `bge-m3:567m` (1.024 dimensiones), el umbral de sugerencias 0,64, el suelo de la búsqueda 0,415 y su margen 0,05, el reintento del indexado pendiente cada 60 segundos, el cierre de las sesiones de agente tras 4 horas sin actividad y el límite de 1 MiB por petición.

</details>

<details>
<summary><b>Clientes</b></summary>

| Variable | La usa | Descripción |
|---|---|---|
| `ATLAS_URL` | gancho de Claude Code, plugin de Hermes | Dirección de Atlas |
| `ATLAS_CLAVE` | gancho de Claude Code, plugin de Hermes | Tu clave MCP |
| `MCP_ATLAS_API_KEY` | plugin de Hermes | La clave tal como la guarda `hermes mcp add atlas`; se usa si falta `ATLAS_CLAVE` |
| `HERMES_HOME` | plugin de Hermes | Carpeta del perfil fuera de Hermes (por defecto `~/.hermes`) |
| `CEREBRO_URL`, `CEREBRO_CLAVE`, `MCP_CEREBRO_API_KEY` | gancho de Claude Code, plugin de Hermes | Nombres antiguos; se leen si faltan los `ATLAS_*` |

El plugin de Hermes lee primero del ámbito de secretos de Hermes y después del `.env` de la carpeta del perfil.

</details>

<details>
<summary><b>Desarrollo de la web</b></summary>

| Variable | Por defecto | Descripción |
|---|---|---|
| `VITE_API` | — | `falsa` compila la web con datos de ejemplo (también `?falsa=1` en la dirección) |
| `CEREBRO_URL` | `http://127.0.0.1:3412` | Servidor al que `web/vite.real.config.ts` reenvía `/api`, `/mcp` y `/kit` |

</details>

<a id="privacy-security"></a>
## Privacidad y seguridad

- **Lo que nadie más ve.** Tu cerebro personal solo lo lees tú. No se puede compartir ni publicar, y el rol de administración no da acceso al contenido de nadie: solo gestiona invitaciones y cuentas. Tu rastro privado (lo que pediste a tus agentes y los resúmenes de sesión) también es solo tuyo. Como en cualquier servicio autoalojado, quien opera el servidor y sus copias tiene acceso a la base de datos.
- **Oculto es igual que inexistente.** Un documento que no puedes leer responde exactamente igual que uno que no existe. Lo visible se filtra antes de buscar, ordenar, limitar, contar, sugerir o dibujar el grafo, y un enlace solo aparece si puedes leer sus dos extremos.
- **Claves y contraseñas guardadas como huella.** Las claves MCP son 32 bytes aleatorios, se enseñan una vez y se guarda su huella SHA-256; igual las sesiones web y los enlaces de un solo uso. Las contraseñas van con scrypt (N = 2¹⁴, r = 8, p = 5). La cookie de sesión es `httpOnly`, `Secure` y `SameSite=Lax`. Revocar una clave vale desde la llamada siguiente.
- **Limpieza de lo que escriben los agentes.** Todo lo que vaya entre `<private>` y `</private>` se quita antes de guardar (una etiqueta sin cerrar quita todo lo que sigue), y los ganchos también lo quitan de las búsquedas. En lo que escribe un agente, lo que parece un secreto se cambia por `[oculto]`: claves privadas, claves de Atlas, tokens de GitHub, AWS, `sk-` al estilo de OpenAI, Stripe y Slack, contraseñas dentro de URL, cabeceras `Authorization`, variables `*PASSWORD=` y asignaciones de `password` o `api_key`. En la web solo se quita `<private>`: el resto es lo que escribió la persona.
- **El rastro privado.** Cada petición que haces a un agente queda en tu rastro, para que no se pierda nada si la sesión se corta. Nunca entra en la búsqueda, en el grafo ni en un proyecto; solo lo ves tú (en **Sesiones de tus agentes**, dentro de tu cerebro personal), y tus propios agentes reciben tus 5 últimas entradas de un proyecto en `context_get`.
- **Otras medidas.** `/mcp` rechaza cabeceras `Origin` ajenas (protección contra DNS rebinding), todas las respuestas llevan `Cache-Control: no-store` y la última cuenta de administración activa no se puede inhabilitar.

<a id="memory-model"></a>
## El modelo de memoria

Atlas toma algunas ideas muy estudiadas de la memoria humana. Ninguna oculta ni borra nada: solo cambian el orden en que vuelven las cosas.

**Episodios y conocimiento estable.** Lo que pasa mientras se trabaja se guarda como `episodio` (memoria episódica). Lo que ya se sabe de forma estable es un `hecho`, una `decision`, una `guia` o un `concepto`. `context_get` devuelve las dos cosas por separado.

**Olvido con refuerzo (ACT-R).** Cada persona tiene su propia activación para cada documento, según la ecuación de aprendizaje de base de ACT-R (Anderson y Schooler, 1991):

$$B_i = \ln\Big(\sum_j t_j^{-d}\Big), \qquad d = 0.5$$

donde *t<sub>j</sub>* son los segundos desde cada uso (como mínimo 1 s) y *d* = 0,5 es el decaimiento estándar en la literatura de ACT-R. Cuentan como uso abrir un documento (en la web o con `document_get`) y `memory_mark_used`; crearlo, editarlo o salir en una lista de resultados, no. Lo que hace una persona nunca cambia el orden de otra. Lo fijado va siempre primero.

**Consolidación.** Los agentes proponen una síntesis a partir de 1 a 10 episodios del mismo proyecto (`consolidation_propose`). La propuesta espera en **Propuestas**, la bandeja de quienes pueden escribir en el proyecto y leer todas sus fuentes. Quien la confirma (con cambios, si hace falta) pasa a ser su autor; el documento nuevo hereda los permisos del proyecto y recibe un enlace `se_basa_en` a cada episodio. Una conjetura de un agente nunca se convierte en un hecho sin que la vea una persona.

**Activación de vecinos.** En `context_get`, los tres primeros documentos (fijados, luego estables, luego episodios) hacen de semilla. Cada documento visible a un enlace de distancia suma 1/(60 + puesto de la semilla); se devuelven hasta 3 vecinos, cada uno con su motivo (`enlazado con "<título>" (<tipo de enlace>)`).

**Búsqueda por significado, con números medidos.** La búsqueda mezcla tres listas ordenadas con Reciprocal Rank Fusion (Cormack, Clarke y Büttcher, 2009; k = 60): palabras (texto completo de PostgreSQL, hasta 200), significado (bge-m3, los 20 más cercanos) y la activación de quien busca. Los números se midieron, no se inventaron ([umbral](docs/plan/medidas/umbral.md), [búsqueda](docs/plan/medidas/busqueda.md)):

| Valor | Para qué | Cómo se midió |
|---|---|---|
| Umbral de parecido **0,64** | Sugerencias entre proyectos («dicen lo mismo con otras palabras») | 60 pares sintéticos en español: el mejor F1, 0,879 (precisión 0,806, exhaustividad 0,967), en 0,6405 |
| Suelo **0,415** + margen **0,05** | Un resultado entra en la lista «significado» si su coseno es ≥ 0,415 y no queda a más de 0,05 del mejor | 15 documentos y 55 consultas (37 con respuesta y 18 sin relación): la consulta sin relación más alta llegó a 0,4108; la respuesta más baja sin palabras en común empezó en 0,4223; ninguna respuesta quedó a más de 0,0366 del mejor |

<a id="development"></a>
## Desarrollo

Requisitos: Node 26 (la versión de la imagen Docker), Python 3 para las pruebas del plugin de Hermes y, si quieres búsqueda por significado, Ollama con `bge-m3:567m`.

```bash
npm ci
bash scripts/check.sh        # tipos, pruebas unitarias, pruebas del plugin de Hermes y compilación de la web
bash scripts/aceptacion.sh   # los 20 escenarios de aceptación
```

Las pruebas usan PGlite y un embedder falso y determinista; la única prueba que llama a un Ollama real se salta sola si Ollama no está en marcha.

**Ejecutarlo en local con PGlite** (sin Docker y sin PostgreSQL):

```bash
npx tsc -p tsconfig.json && npx vite build
mkdir -p .datos
export PUBLIC_ORIGIN=http://localhost:3000 PGLITE_DIR=.datos/pglite
node dist/src/consola.js crear-admin --email you@example.com --nombre "Your Name"
node dist/src/servidor.js    # escribe «Atlas escucha en …»
```

Con PGlite, las órdenes de consola se lanzan con el servidor parado: PGlite no admite dos procesos sobre la misma carpeta.

```text
.
├── src/
│   ├── servidor.ts     # arranque: lee el entorno, escucha y reindexa cada minuto
│   ├── consola.ts      # crear-admin, enlace-contrasena
│   ├── app.ts          # migraciones + rutas de Fastify
│   ├── acceso/         # el módulo único de acceso: quién lee y escribe qué
│   ├── bd/             # conexión PGlite o pg, migraciones
│   ├── cuentas/        # contraseñas, enlaces de un solo uso, sesiones, claves MCP
│   ├── dominio/        # documentos, enlaces, búsqueda, grafo, contexto, sesiones, kit
│   ├── http/           # rutas de la API web
│   └── mcp/            # servidor MCP, herramientas, instrucciones y prompts
├── web/                # web con Preact + Vite
├── kit/                # gancho de Claude Code y plugin de Hermes, servidos en /kit/
├── tests/              # pruebas unitarias, de aceptación, de integración y del plugin de Hermes
├── scripts/            # check.sh, aceptacion.sh, medir-umbral.ts
├── compose.yaml
└── Dockerfile
```

<a id="limits-roadmap"></a>
## Límites conocidos y hoja de ruta

- **Primero en español.** La interfaz web hoy solo está en español. También lo están los textos que recibe el agente (instrucciones, descripciones de herramientas, prompts, salida del gancho) y los identificadores de los tipos de documento y de enlace. La búsqueda por palabras usa la configuración de texto en español de PostgreSQL; la búsqueda por significado (bge-m3) es multilingüe.
- **Frases muy cortas.** Con documentos muy cortos (un título y una frase), las consultas que no comparten ninguna palabra con la respuesta pueden escaparse de la búsqueda por significado: 2 de las 27 consultas medidas con respuesta («sueldo», 0,3871, y «recuperar lo que se borró», 0,3572). La búsqueda por palabras sigue encontrando el documento cuando coincide alguna palabra. Los márgenes medidos son pequeños y el corpus es sintético.
- **Hermes no puede avisar al agente al cerrar.** `on_session_finalize` nunca se convierte en un turno del modelo, así que el plugin no puede pedirle al agente que guarde lo que falte. Lo cubren el guardado en el momento y el aviso después de una compactación.
- **Despliegue en Coolify sin probar todavía.** La imagen Docker y el Compose se han ejecutado de punta a punta en local (pgvector, Ollama con `bge-m3:567m`, MCP y búsqueda); falta el primer despliegue real en Coolify.
- **Escala.** Lo visible se calcula en cada consulta y la búsqueda por significado es exacta (sin índice HNSW), para que nada se ordene antes de filtrarse. Se espera que vaya bien con decenas de miles de documentos; con más no se ha medido.

Fuera de la v1: sincronizar o exportar a otros equipos, importar memorias antiguas, adjuntos y PDF, un chat alojado en el servicio y la publicación automática.

<a id="acknowledgements"></a>
## Agradecimientos

- **[rsc-brain](https://github.com/ericrisco/rsc-brain)** (MIT, Eric Risco), que inspiró los documentos tipados y la consolidación por propuestas que confirma una persona. El código del grafo de Atlas es propio.
- **[Engram](https://github.com/Gentleman-Programming/engram)**, que inspiró los ganchos que guardan en el momento y alrededor de la compactación.
- J. R. Anderson y L. J. Schooler, «Reflections of the environment in memory», *Psychological Science* 2(6), 1991, la base del modelo de activación.
- G. V. Cormack, C. L. A. Clarke y S. Büttcher, «Reciprocal Rank Fusion outperforms Condorcet and individual rank learning methods», SIGIR 2009.
- Las tipografías **IBM Plex** y **Fraunces**, con licencia SIL Open Font License 1.1 (textos de la licencia en [`web/public/fonts/`](web/public/fonts/)).

<a id="license"></a>
## Licencia

[MIT](LICENSE) © 2026 sicora. Úsalo para lo que quieras.
