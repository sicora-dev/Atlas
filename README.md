<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/banner-dark.png">
    <img src=".github/assets/banner-light.png" alt="Atlas">
  </picture>
</p>

<p align="center"><strong>Shared memory for your team and its AI agents</strong></p>

<p align="center">
  <b>English</b> · <a href="README.es.md">Español</a> · <a href="README.fr.md">Français</a> · <a href="README.ru.md">Русский</a> · <a href="README.zh-CN.md">中文</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License: MIT">
  <img src="https://img.shields.io/badge/MCP-HTTP-6f42c1.svg" alt="MCP over HTTP">
  <img src="https://img.shields.io/badge/self--hosted-yes-2ea44f.svg" alt="Self-hosted">
  <img src="https://img.shields.io/badge/Node-26-339933.svg?logo=nodedotjs&logoColor=white" alt="Node 26">
  <img src="https://img.shields.io/badge/PostgreSQL-pgvector-4169E1.svg?logo=postgresql&logoColor=white" alt="PostgreSQL + pgvector">
  <img src="https://img.shields.io/badge/Ollama-bge--m3-000000.svg?logo=ollama&logoColor=white" alt="Ollama with bge-m3">
  <a href="https://m8ven.ai/mcp/sicora-dev/atlas?s=readme"><img src="https://m8ven.ai/badge/mcp/sicora-dev/atlas" alt="M8ven Score"></a>
</p>

## Contents

- [What is Atlas](#what-is-atlas)
- [Features](#features)
- [Screenshots](#screenshots)
- [How it works](#how-it-works)
- [Quick start with Docker Compose](#quick-start)
- [Connect your agents](#connect-agents)
- [MCP reference](#mcp-reference)
- [Examples](#examples)
- [Configuration](#configuration)
- [Privacy and security](#privacy-security)
- [The memory model](#memory-model)
- [Development](#development)
- [Known limits and roadmap](#limits-roadmap)
- [Acknowledgements](#acknowledgements)
- [License](#license)

<a id="what-is-atlas"></a>
## What is Atlas

Atlas is a memory that you install on your own server and share with your team and its AI agents. It has a web app for people and an MCP server for agents: everyone connects their own agents (Claude Code, Hermes or any MCP client) and they all work from the same context. Knowledge lives in typed, linked documents inside projects, with per-project and per-document permissions and a private personal brain for each person.

**Why it exists.** Every agent session starts from zero. Decisions, fixes, failed attempts and the preferences of the people you work with get lost between sessions, and between people. Atlas keeps that knowledge in one place, brings it back to the agent before it plans, and saves new knowledge the moment it appears, without anyone having to remember to do it.

<a id="features"></a>
## Features

**Team and permissions**
- Invite-only accounts: single-use links that expire after 72 hours. The first admin is created from the server console.
- A private personal brain for every account. Nobody else can read it, not even admins.
- Projects shared for reading or writing; single documents shared with one person; documents published to every active account.
- Every request checks access in the database, so revoking a grant or a key takes effect on the next call.

**Documents and graph**
- Six document types: `episodio` (episode), `nota` (note), `hecho` (fact), `decision`, `guia` (guide) and `concepto` (concept).
- Typed links, also across projects: `relaciona`, `depende_de`, `parte_de`, `contradice`, `sustituye` and `se_basa_en`.
- An interactive graph of everything you can read (up to 500 nodes and 2,000 links per view).
- Revisions with conflict detection, and cross-project suggestions that explain why two documents look related.

**Memory**
- Hybrid search: words + meaning (bge-m3 on Ollama) + your own usage history, fused with Reciprocal Rank Fusion.
- Forgetting with reinforcement (ACT-R): what you use rises, what you don't use sinks. Nothing is hidden or deleted.
- Neighbour activation: when an agent loads context, documents linked to the most relevant ones come along.
- Consolidation: agents propose a fact, decision, guide or concept from 1 to 10 episodes; a person confirms it.

**Agents**
- MCP server at `/mcp` with 17 tools, 2 prompts and built-in instructions that tell the agent when to search and when to save.
- Personal keys scoped to chosen projects, read-only or read-write.
- Claude Code hooks and a Hermes plugin: context at session start, relevant documents on every message, and a safety net on compaction, subagents and session close.
- If Atlas is down, the agent carries on without it.

**Self-hosted**
- One Docker image with the server, the web app and the agent kit. Compose file with `app`, `db` and `ollama`.
- Embeddings run on your own Ollama: no third-party AI service is called.
- Database migrations run on startup. For development, PGlite replaces PostgreSQL: no Docker needed.

<a id="screenshots"></a>
## Screenshots

> The web interface is currently in Spanish.

| | |
|---|---|
| <img src=".github/assets/screenshots/home.png" alt="Home" width="100%"><br>**Home** · your personal brain, your projects and what others shared with you | <img src=".github/assets/screenshots/graph.png" alt="Graph" width="100%"><br>**Graph** · documents and typed links across projects |
| <img src=".github/assets/screenshots/document.png" alt="Document" width="100%"><br>**Document** · links, sources and suggestions | <img src=".github/assets/screenshots/search.png" alt="Search" width="100%"><br>**Search** · words and meaning in one box |
| <img src=".github/assets/screenshots/agents.png" alt="Connect agents" width="100%"><br>**Connect agents** · keys and copy-paste setup | <img src=".github/assets/screenshots/inbox.png" alt="Inbox" width="100%"><br>**Inbox** · syntheses proposed by agents |
| <img src=".github/assets/screenshots/sessions.png" alt="Agent sessions" width="100%"><br>**Agent sessions** · what you asked your agents, visible only to you | <img src=".github/assets/screenshots/mobile.png" alt="Mobile" width="100%"><br>**Mobile** · the same app on a phone |

<a id="how-it-works"></a>
## How it works

### Architecture

```mermaid
flowchart LR
  subgraph clients["Your team's machines"]
    CC["Claude Code<br/>+ Atlas hooks"]
    HE["Hermes<br/>+ atlas plugin"]
    OT["Other MCP clients"]
    BR["Browser"]
  end
  subgraph server["Your server"]
    APP["Atlas server (Fastify)<br/>/mcp · /api · /kit · web app"]
    DB[("PostgreSQL + pgvector")]
    OL["Ollama · bge-m3"]
  end
  CC -->|"MCP over HTTP · Bearer key"| APP
  HE -->|"MCP over HTTP · Bearer key"| APP
  OT -->|"MCP over HTTP · Bearer key"| APP
  BR -->|"HTTPS · session cookie"| APP
  APP --> DB
  APP -->|"embeddings"| OL
```

### When knowledge is saved

The agent saves an episode the moment something worth keeping happens. The hooks and the plugin add a safety net that does not depend on the agent remembering.

```mermaid
sequenceDiagram
  actor P as Person
  participant A as Agent
  participant H as Hook or plugin
  participant S as Atlas
  H->>S: project_resolve, session_start, context_get
  S-->>H: pinned, stable, latest episodes, neighbours
  H-->>A: context at session start
  P->>A: request
  H->>S: trail_add (private trail)
  H->>S: document_search (top 3)
  H-->>A: relevant documents
  A->>S: episode_save when there is a decision, correction, fix, discovery or failed attempt
  Note over S: Episodes go to the project linked to the repository,<br/>or to the personal brain
  H->>S: trail_add on compaction and when a subagent finishes
  H->>S: session_end with a summary when the session closes
  Note over S: Prompts and summaries stay in the private trail,<br/>never in a project
```

### Permissions

```mermaid
flowchart TD
  ACC["Account<br/>(invite only)"]
  ACC --> PB["Personal brain<br/>only its owner, never shared,<br/>not even admins"]
  ACC --> PR["Project<br/>owner + read or write grants"]
  PR --> DOC["Document<br/>inherits project access,<br/>or its own read or write grants,<br/>or public to all accounts"]
  ACC --> KEY["Agent key<br/>chosen projects + read or write"]
  KEY -.->|"never more than the account can read"| PR
```

### Search

```mermaid
flowchart LR
  Q["Query"] --> VIS["Only documents<br/>the reader can see"]
  VIS --> W["Words<br/>PostgreSQL full-text"]
  VIS --> M["Meaning<br/>bge-m3 cosine"]
  W --> ACT["Activation<br/>reader's own ACT-R score"]
  M --> ACT
  W --> RRF["RRF<br/>sum of 1/(60 + rank)"]
  M --> RRF
  ACT --> RRF
  RRF --> R["Results<br/>pinned first"]
```

<a id="quick-start"></a>
## Quick start with Docker Compose

> Tested end to end with Docker Compose on a clean machine: build, health check, admin account, MCP (17 tools), pgvector embeddings and search by meaning. A Coolify deployment has not been tested yet; please report anything that fails.

You need Docker with Compose, room for the embedding model (about 1.2 GB) and, for real use, a domain with HTTPS (session cookies are `Secure`).

**1. Get the code and create `.env`.** `compose.yaml` is written for Coolify, which generates `SERVICE_PASSWORD_POSTGRES` by itself. With plain `docker compose`, set it yourself:

```bash
git clone https://github.com/sicora-dev/Atlas.git
cd Atlas
cat > .env <<'EOF'
# The address people and agents use, with no trailing slash
PUBLIC_ORIGIN=http://localhost:3000
# Database password (Coolify generates it; set any long random string here)
SERVICE_PASSWORD_POSTGRES=replace-with-a-long-random-string
EOF
```

**2. Publish the port.** The Compose file only `expose`s port 3000, because Coolify's proxy sits in front of it. To reach the app directly, add a `compose.override.yaml` (Docker Compose merges it automatically):

```yaml
services:
  app:
    ports:
      - "127.0.0.1:3000:3000"
```

**3. Start it.**

```bash
docker compose up -d --build
curl http://localhost:3000/api/salud    # → {"ok":true}
```

On first start, `ollama` downloads `bge-m3:567m` (about 1.2 GB). Meanwhile Atlas already saves and searches by words; anything saved in the meantime is indexed by meaning as soon as the model answers (the server retries every minute).

**4. Create the first admin account** (once, from the console; there is no public sign-up). The password is asked for and not shown:

```bash
docker compose exec app node dist/src/consola.js crear-admin --email you@example.com --nombre "Your Name"
```

It prints `Cuenta de administración creada: you@example.com`. Open `PUBLIC_ORIGIN` in your browser, sign in, and invite your team from **Administración** (each invitation link works once and expires after 72 hours). If someone forgets their password:

```bash
docker compose exec app node dist/src/consola.js enlace-contrasena --email you@example.com
```

**Backups.** Everything important lives in the `atlas-db` volume:

```bash
docker compose exec db pg_dump -U atlas -d atlas -Fc -f /tmp/atlas.dump
docker compose cp db:/tmp/atlas.dump ./atlas.dump
```

### Deploy on Coolify

1. **New Resource** → your copy of this repository → **Docker Compose**, keeping `compose.yaml`.
2. In **Environment Variables**, set `PUBLIC_ORIGIN` (for example `https://atlas.example.com`, no trailing slash). Leave `SERVICE_PASSWORD_POSTGRES` alone: Coolify generates it.
3. In **Domains**, give the `app` service the same domain, internal port **3000**. `db` and `ollama` get no domain.
4. **Deploy**. Check that the `app` logs show `Atlas escucha en …` and that `https://atlas.example.com/api/salud` returns `{"ok":true}`.
5. In the `app` service **Terminal**: `node dist/src/consola.js crear-admin --email you@example.com --nombre "Your Name"`.

Updates are a **Redeploy**: migrations run on startup.

<a id="connect-agents"></a>
## Connect your agents

Each person creates a key in the web app under **Conectar agentes** (Connect agents): a name, the projects it can use, and read-only or read-write. The key (`cb_` followed by 43 characters) is shown once. The same page shows the exact commands below with your server address filled in.

So that agents know which project they are in, link each project to its repository in the web app (the address from `git remote get-url origin`). Outside a linked repository, agents use the personal brain.

### Claude Code

```bash
# 1. In ~/.zshrc or ~/.bashrc: the key stays in your environment, never in a project file
export ATLAS_URL="https://atlas.example.com"
export ATLAS_CLAVE="paste-your-key-here"
claude mcp add --transport http --scope user atlas https://atlas.example.com/mcp --header 'Authorization: Bearer ${ATLAS_CLAVE}'

# 2. Automatic recall: download the hook and copy the "hooks" block into ~/.claude/settings.json
mkdir -p ~/.claude/atlas && curl -fsS https://atlas.example.com/kit/claude-code/atlas-gancho.mjs -o ~/.claude/atlas/atlas-gancho.mjs
curl -fsS https://atlas.example.com/kit/claude-code/hooks.json
```

The single quotes matter: Claude Code expands `${ATLAS_CLAVE}` when it connects. The hook (Node 22+, no dependencies) runs on these events:

| Event | What it does |
|---|---|
| `SessionStart` (`startup`, `resume`, `clear`, `compact`) | Resolves the project from the repository, opens a session and injects its context |
| `UserPromptSubmit` | Writes the prompt to your private trail and adds the 3 most relevant documents |
| `PreCompact` | Saves a summary to your private trail before compacting |
| `SubagentStop` | Saves the subagent's result to your private trail |
| `Stop` | After 10 requests with no `episode_save`, reminds the agent once to save what is missing |
| `SessionEnd` | Closes the session with a summary in your private trail |

The whole hook has a 3-second budget. If Atlas does not answer, it exits quietly and waits 60 seconds before trying again.

**3. Tell the agent to use it.** Paste this into the project's `CLAUDE.md` (it contains no key). The kit serves it in Spanish, as is:

```markdown
## Atlas
Usa Atlas (servidor MCP «atlas»): busca antes de decidir y guarda las decisiones en el momento.
Al cerrar, usa el prompt cerrar_sesion.
```

**4. Check it.** Open Claude Code in a linked repository and ask: *"What does Atlas know about this project?"*

### Hermes

```bash
# 1. MCP server: answer "yes" when asked about authentication and paste your key.
#    Hermes stores it in ~/.hermes/.env as MCP_ATLAS_API_KEY.
hermes mcp add atlas --url https://atlas.example.com/mcp

# 2. Automatic recall: the "atlas" plugin
mkdir -p ~/.hermes/plugins/atlas
curl -fsS https://atlas.example.com/kit/hermes/atlas/__init__.py -o ~/.hermes/plugins/atlas/__init__.py
curl -fsS https://atlas.example.com/kit/hermes/atlas/plugin.yaml -o ~/.hermes/plugins/atlas/plugin.yaml
echo 'ATLAS_URL=https://atlas.example.com' >> ~/.hermes/.env
hermes plugins enable atlas
```

The plugin does not replace your memory provider (Hermes allows only one): it is a standalone plugin that works alongside it through the `pre_llm_call`, `post_llm_call`, `subagent_stop`, `post_compaction` and `on_session_finalize` hooks. Each hook has a 2-second budget. Add the same text as above to the project's `AGENTS.md`.

To change the key (for example, to a read-only one), revoke the old key in the web app and replace `MCP_ATLAS_API_KEY` in `~/.hermes/.env`. Hermes reconnects with the new key within 30 seconds, without restarting the gateway.

### Any MCP client

- URL: `https://atlas.example.com/mcp` (Streamable HTTP, stateless)
- Header: `Authorization: Bearer <your key>`
- Browsers from another origin are rejected: if an `Origin` header is sent, it must equal `PUBLIC_ORIGIN`.

```bash
curl -s https://atlas.example.com/mcp \
  -H "Authorization: Bearer $ATLAS_CLAVE" \
  -H 'content-type: application/json' \
  -H 'accept: application/json, text/event-stream' \
  -H 'mcp-protocol-version: 2025-06-18' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

<a id="mcp-reference"></a>
## MCP reference

On connection, the server sends `instructions` (under 2,000 characters) that tell the agent how to work: resolve the project, read the context, search before deciding, save in the moment, never save secrets, propose syntheses and close the session. Each tool description starts with *"Cuándo usarla:"* (when to use it). The agent-facing texts are in Spanish.

<details>
<summary><b>Tools (17)</b></summary>

| Tool | Access | What it does | When the agent uses it |
|---|---|---|---|
| `project_list` | read | Lists the projects this key can read, with your access level | To see which projects are available |
| `project_resolve` | read | Maps a `git remote` URL to a project; falls back to the personal brain | At the start of a session in a repository |
| `document_search` | read | Hybrid search with filters by project and type; paginated (`limit` 1–50, default 20) | Before deciding or answering, and when the person mentions something from the past |
| `document_get` | read | Reads a full document with its sources; counts as a use | To read a document found in a search or in the context |
| `graph_neighbors` | read | Lists a document's links, filterable by link type | Before changing a document, to see what depends on it |
| `association_suggest` | read | Up to 5 similar documents from other projects, with the reason; creates no links | After saving something important |
| `context_get` | read | Pinned, stable, latest episodes, neighbours and your recent private trail for a project | At the start of a task, or when resuming one |
| `document_create` | write | Creates a document of any type | To save stable knowledge or a note that does not belong to this session |
| `document_update` | write | Edits title, body or tags against the current `revision_id` (`CONFLICT` if it changed) | To correct a document |
| `link_create` | write | Creates a typed link between two documents | When a document depends on, is part of, contradicts or replaces another |
| `link_remove` | write | Removes a typed link | When a link no longer holds |
| `memory_mark_used` | write | Records a use (raises its activation for you) | When a document really helped with the task |
| `consolidation_propose` | write | Proposes a fact, decision, guide or concept from 1–10 episodes of one project | When several episodes teach the same thing |
| `session_start` | write | Opens a session and picks where episodes are saved | At the start, after `project_resolve` |
| `episode_save` | write | Saves an episode; the same `topic` in the same session updates it | The moment there is a decision, correction, preference, fix, discovery or failed attempt |
| `trail_add` | write | Adds text to your private trail | Called by the hook or plugin with each request |
| `session_end` | write | Closes the session; the summary goes to your private trail | When the session ends |

A read-only key does not see the write tools in `tools/list`, and calling one returns `FORBIDDEN`. Errors come back as `isError` with `{"error": "NOT_FOUND" | "FORBIDDEN" | "CONFLICT" | "INVALID" | "INTERNAL"}`. Something you cannot read answers exactly like something that does not exist (`NOT_FOUND`).

</details>

<details>
<summary><b>Prompts (2) and resources</b></summary>

| Prompt | What it does |
|---|---|
| `cerrar_sesion` | Close the session: save what is still pending with `episode_save`, then call `session_end` with Goal / Done / Decided / Pending |
| `consolidar` | Consolidate: search episodes, and if 1–10 teach the same thing, call `consolidation_propose` |

The server exposes no MCP resources.

</details>

<a id="examples"></a>
## Examples

All data below is invented.

### An agent that already knows the project

Ana opens Claude Code in `acme/checkout`. Before she types anything, the `SessionStart` hook injects this (literal output; the hook writes its headings in Spanish):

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

> **Ana:** Add retries to the Stripe webhook handler.
>
> **Agent:** Last week the team decided to de-duplicate Stripe events by `event.id` in `processed_events`, and rejected locking by `order_id` because it deadlocked under load. I'll add the retries on top of that table, with no lock, and keep the unique index as the guard.
>
> *(…the agent implements it, then calls `episode_save` with topic `stripe-webhook-retries`)*

Bruno, who has read access to the project, gets the same context in his own session the next morning.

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

Result (`structuredContent`). Calling it again with the same `topic` in the same session updates the same document and returns `"created": false`:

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

`match` says which list found the document: `palabras` (words), `significado` (meaning) or `ambos` (both).

<a id="configuration"></a>
## Configuration

<details>
<summary><b>Server</b></summary>

| Variable | Default | Description |
|---|---|---|
| `PUBLIC_ORIGIN` | — (required) | Public address, `http(s)://host[:port]`, no trailing slash. Used in invitation links, in the agent kit and to check the `Origin` of `/mcp` |
| `DATABASE_URL` | — | PostgreSQL with pgvector. Either this or `PGLITE_DIR` is required |
| `PGLITE_DIR` | — | PGlite data folder (development). Its parent folder must exist |
| `PORT` | `3000` | HTTP port |
| `HOST` | `0.0.0.0` | Listen address |
| `OLLAMA_URL` | `http://127.0.0.1:11434` | Ollama server for embeddings (`http://ollama:11434` in Compose) |
| `SERVICE_PASSWORD_POSTGRES` | generated by Coolify | Database password used by `compose.yaml`; set it in `.env` with plain `docker compose` |

Fixed in code, not configurable: the model `bge-m3:567m` (1,024 dimensions), the suggestion threshold 0.64, the search floor 0.415 and margin 0.05, pending indexing retried every 60 seconds, agent sessions closed after 4 hours without activity, request bodies up to 1 MiB.

</details>

<details>
<summary><b>Clients</b></summary>

| Variable | Used by | Description |
|---|---|---|
| `ATLAS_URL` | Claude Code hook, Hermes plugin | Atlas address |
| `ATLAS_CLAVE` | Claude Code hook, Hermes plugin | Your MCP key |
| `MCP_ATLAS_API_KEY` | Hermes plugin | The key as stored by `hermes mcp add atlas`; used when `ATLAS_CLAVE` is missing |
| `HERMES_HOME` | Hermes plugin | Profile folder when running outside Hermes (default `~/.hermes`) |
| `CEREBRO_URL`, `CEREBRO_CLAVE`, `MCP_CEREBRO_API_KEY` | Claude Code hook, Hermes plugin | Older names, still read when the `ATLAS_*` ones are missing |

The Hermes plugin reads its values from the Hermes secret scope first and then from `.env` in the profile folder.

</details>

<details>
<summary><b>Web development</b></summary>

| Variable | Default | Description |
|---|---|---|
| `VITE_API` | — | `falsa` builds the web app with sample data (also `?falsa=1` in the address) |
| `CEREBRO_URL` | `http://127.0.0.1:3412` | Server that `web/vite.real.config.ts` proxies `/api`, `/mcp` and `/kit` to |

</details>

<a id="privacy-security"></a>
## Privacy and security

- **What nobody else sees.** Your personal brain is readable only by you. It cannot be shared or published, and the admin role does not grant access to anyone's content: admins manage invitations and accounts only. Your private trail (the prompts you sent your agents and the session summaries) is also yours alone. As with any self-hosted service, whoever operates the server and its backups has access to the database.
- **Hidden means non-existent.** A document you cannot read answers exactly like one that does not exist. Visibility is filtered before searching, sorting, limiting, counting, suggesting or drawing the graph, and a link is shown only if you can read both ends.
- **Keys and passwords stored as hashes.** MCP keys are 32 random bytes, shown once and stored as a SHA-256 hash; web sessions and single-use links too. Passwords use scrypt (N = 2¹⁴, r = 8, p = 5). The session cookie is `httpOnly`, `Secure` and `SameSite=Lax`. Revoking a key works on the next call.
- **Cleaning what agents write.** Everything between `<private>` and `</private>` is dropped before saving (an unclosed tag drops everything after it), and the hooks also remove it from search queries. In anything an agent writes, likely secrets are replaced with `[oculto]`: private keys, Atlas keys, GitHub, AWS, OpenAI-style `sk-`, Stripe and Slack tokens, passwords inside URLs, `Authorization` headers, `*PASSWORD=` variables and `password`/`api_key` assignments. In the web app, only `<private>` is removed: the rest is what the person typed.
- **The private trail.** Each request you send an agent is kept in your trail so nothing is lost if a session is cut short. It never enters search, the graph or a project; only you see it (in **Sesiones de tus agentes**, inside your personal brain) and your own agents get your last 5 entries for a project in `context_get`.
- **Other measures.** `/mcp` rejects foreign `Origin` headers (DNS-rebinding protection), every response is `Cache-Control: no-store`, and the last active admin cannot be disabled.

<a id="memory-model"></a>
## The memory model

Atlas borrows a few well-studied ideas from human memory. None of them hides or deletes anything: they only change the order in which things come back.

**Episodes and stable knowledge.** What happens during work is saved as an `episodio` (episodic memory). What is known for good is a `hecho`, `decision`, `guia` or `concepto`. `context_get` returns both, separately.

**Forgetting with reinforcement (ACT-R).** Each person has their own activation for each document, from the base-level learning equation of ACT-R (Anderson and Schooler, 1991):

$$B_i = \ln\Big(\sum_j t_j^{-d}\Big), \qquad d = 0.5$$

where *t<sub>j</sub>* is the time in seconds since each use (at least 1 s), and *d* = 0.5 is the standard decay in the ACT-R literature. Opening a document (web or `document_get`) and `memory_mark_used` count as uses; creating, editing or appearing in a result list do not. One person's activity never changes another person's order. Pinned documents always come first.

**Consolidation.** Agents propose a synthesis from 1 to 10 episodes of the same project (`consolidation_propose`). It waits in the **Propuestas** inbox of the people who can write in the project and read all its sources. Whoever confirms it (with edits, if needed) becomes its author; the new document inherits the project's permissions and gets a `se_basa_en` link to each episode. A guess by an agent never becomes a fact without a person seeing it.

**Neighbour activation.** In `context_get`, the first three documents (pinned, then stable, then episodes) act as seeds. Each visible document one link away scores 1/(60 + seed rank); up to 3 neighbours are returned, each with its reason (`enlazado con "<title>" (<link type>)`).

**Search by meaning, with measured numbers.** Search fuses three ranked lists with Reciprocal Rank Fusion (Cormack, Clarke and Büttcher, 2009; k = 60): words (PostgreSQL full-text, up to 200), meaning (bge-m3, the 20 closest) and the reader's activation. The numbers were measured, not guessed ([threshold](docs/plan/medidas/umbral.md), [search](docs/plan/medidas/busqueda.md)):

| Value | Used for | How it was measured |
|---|---|---|
| **0.64** similarity threshold | Cross-project suggestions ("says the same thing in other words") | 60 synthetic pairs in Spanish: best F1 0.879 (precision 0.806, recall 0.967) at 0.6405 |
| **0.415** floor + **0.05** margin | A result enters the meaning list if its cosine is ≥ 0.415 and within 0.05 of the best | 15 documents, 55 queries (37 with an answer, 18 unrelated): the highest unrelated query reached 0.4108; the lowest answer sharing no words started at 0.4223; no answer was more than 0.0366 below the best |

<a id="development"></a>
## Development

Requirements: Node 26 (the version in the Docker image), Python 3 for the Hermes plugin tests, and optionally Ollama with `bge-m3:567m` for search by meaning.

```bash
npm ci
bash scripts/check.sh        # types, unit tests, Hermes plugin tests and web build
bash scripts/aceptacion.sh   # the 20 acceptance scenarios
```

The tests use PGlite and a fake, deterministic embedder; the only test that calls a real Ollama skips itself if Ollama is not running.

**Run it locally with PGlite** (no Docker, no PostgreSQL):

```bash
npx tsc -p tsconfig.json && npx vite build
mkdir -p .datos
export PUBLIC_ORIGIN=http://localhost:3000 PGLITE_DIR=.datos/pglite
node dist/src/consola.js crear-admin --email you@example.com --nombre "Your Name"
node dist/src/servidor.js    # prints "Atlas escucha en …"
```

With PGlite, run console commands while the server is stopped: PGlite does not allow two processes on the same folder.

```text
.
├── src/
│   ├── servidor.ts     # entry point: reads the environment, listens, reindexes every minute
│   ├── consola.ts      # crear-admin, enlace-contrasena
│   ├── app.ts          # migrations + Fastify routes
│   ├── acceso/         # the single access module: who can read and write what
│   ├── bd/             # PGlite or pg connection, migrations
│   ├── cuentas/        # passwords, single-use links, sessions, MCP keys
│   ├── dominio/        # documents, links, search, graph, context, sessions, kit
│   ├── http/           # web API routes
│   └── mcp/            # MCP server, tools, instructions and prompts
├── web/                # Preact + Vite web app
├── kit/                # Claude Code hook and Hermes plugin, served at /kit/
├── tests/              # unit, acceptance, integration and Hermes plugin tests
├── scripts/            # check.sh, aceptacion.sh, medir-umbral.ts
├── compose.yaml
└── Dockerfile
```

<a id="limits-roadmap"></a>
## Known limits and roadmap

- **Spanish first.** The web interface is only in Spanish today. So are the texts agents receive (instructions, tool descriptions, prompts, hook output) and the identifiers of document and link types. Keyword search uses PostgreSQL's Spanish text configuration; search by meaning (bge-m3) is multilingual.
- **Very short phrases.** When documents are very short (a title and one sentence), queries that share no words with the answer can be missed by meaning search: 2 of the 27 measured queries with an answer ("sueldo", 0.3871, and "recuperar lo que se borró", 0.3572). Word search still finds a document when a word matches. The measured margins are small and the corpus is synthetic.
- **Hermes cannot prompt the agent at close.** `on_session_finalize` never becomes a model turn, so the plugin cannot ask the agent to save what is missing. In-the-moment saving and the reminder after a compaction cover it.
- **Coolify deployment not tested yet.** The Docker image and Compose file have been run end to end locally (pgvector, Ollama with `bge-m3:567m`, MCP and search); the first real Coolify deployment is still to come.
- **Scale.** Visibility is computed on every query and search by meaning is exact (no HNSW index), so that nothing is ranked before it is filtered. This is expected to be fine for tens of thousands of documents; it has not been measured at larger sizes.

Not in v1: sync or export to other teams, importing old memories, attachments and PDFs, a hosted chat, automatic publishing.

<a id="acknowledgements"></a>
## Acknowledgements

- **[rsc-brain](https://github.com/ericrisco/rsc-brain)** (MIT, Eric Risco), which inspired the typed documents and the propose-then-confirm consolidation. The graph code in Atlas is its own.
- **[Engram](https://github.com/Gentleman-Programming/engram)**, which inspired the hooks that save in the moment and around compaction.
- J. R. Anderson and L. J. Schooler, "Reflections of the environment in memory", *Psychological Science* 2(6), 1991, the basis of the activation model.
- G. V. Cormack, C. L. A. Clarke and S. Büttcher, "Reciprocal Rank Fusion outperforms Condorcet and individual rank learning methods", SIGIR 2009.
- The **IBM Plex** and **Fraunces** typefaces, under the SIL Open Font License 1.1 (license texts in [`web/public/fonts/`](web/public/fonts/)).

<a id="license"></a>
## License

[MIT](LICENSE) © 2026 sicora. Use it for anything you like.
