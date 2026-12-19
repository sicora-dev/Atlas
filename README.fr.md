<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/banner-dark.png">
    <img src=".github/assets/banner-light.png" alt="Atlas">
  </picture>
</p>

<p align="center"><strong>Une mémoire partagée pour votre équipe et ses agents IA</strong></p>

<p align="center">
  <a href="README.md">English</a> · <a href="README.es.md">Español</a> · <b>Français</b> · <a href="README.ru.md">Русский</a> · <a href="README.zh-CN.md">中文</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="Licence : MIT">
  <img src="https://img.shields.io/badge/MCP-HTTP-6f42c1.svg" alt="MCP sur HTTP">
  <img src="https://img.shields.io/badge/self--hosted-yes-2ea44f.svg" alt="Auto-hébergé">
  <img src="https://img.shields.io/badge/Node-26-339933.svg?logo=nodedotjs&logoColor=white" alt="Node 26">
  <img src="https://img.shields.io/badge/PostgreSQL-pgvector-4169E1.svg?logo=postgresql&logoColor=white" alt="PostgreSQL + pgvector">
  <img src="https://img.shields.io/badge/Ollama-bge--m3-000000.svg?logo=ollama&logoColor=white" alt="Ollama avec bge-m3">
</p>

## Sommaire

- [Qu'est-ce qu'Atlas ?](#what-is-atlas)
- [Fonctionnalités](#features)
- [Captures d'écran](#screenshots)
- [Fonctionnement](#how-it-works)
- [Démarrage rapide avec Docker Compose](#quick-start)
- [Connecter vos agents](#connect-agents)
- [Référence MCP](#mcp-reference)
- [Exemples](#examples)
- [Configuration](#configuration)
- [Confidentialité et sécurité](#privacy-security)
- [Le modèle de mémoire](#memory-model)
- [Développement](#development)
- [Limites connues et feuille de route](#limits-roadmap)
- [Remerciements](#acknowledgements)
- [Licence](#license)

<a id="what-is-atlas"></a>
## Qu'est-ce qu'Atlas ?

Atlas est une mémoire que vous installez sur votre propre serveur et que vous partagez avec votre équipe et ses agents IA. Il offre une application web pour les personnes et un serveur MCP pour les agents : chacun y connecte ses propres agents (Claude Code, Hermes ou n'importe quel client MCP), et tous travaillent à partir du même contexte. Le savoir est rangé dans des documents typés et reliés entre eux, au sein de projets, avec des droits par projet et par document, et un cerveau personnel privé pour chaque personne.

**Pourquoi ce projet.** Chaque session d'agent repart de zéro. Les décisions, les bugs corrigés, les pistes abandonnées et les préférences des gens se perdent d'une session à l'autre et d'une personne à l'autre. Atlas conserve ce savoir au même endroit, le rend à l'agent avant qu'il ne planifie et enregistre ce qui est nouveau au moment où ça arrive, sans que personne n'ait à y penser.

<a id="features"></a>
## Fonctionnalités

**Équipe et droits**
- Comptes sur invitation uniquement : liens à usage unique qui expirent au bout de 72 heures. Le premier compte administrateur se crée depuis la console du serveur.
- Un cerveau personnel privé par compte. Personne d'autre ne peut le lire, pas même l'administration.
- Projets partagés en lecture ou en écriture ; documents isolés partagés avec une personne ; documents publiés pour tous les comptes actifs.
- Chaque requête vérifie les accès en base : retirer un droit ou révoquer une clé prend effet dès l'appel suivant.

**Documents et graphe**
- Six types de documents : `episodio` (épisode), `nota` (note), `hecho` (fait), `decision` (décision), `guia` (guide) et `concepto` (concept).
- Liens typés, y compris entre projets : `relaciona`, `depende_de`, `parte_de`, `contradice`, `sustituye` et `se_basa_en`.
- Un graphe interactif de tout ce que vous pouvez lire (jusqu'à 500 nœuds et 2 000 liens par vue).
- Révisions avec détection des conflits, et suggestions entre projets qui expliquent pourquoi deux documents semblent liés.

**Mémoire**
- Recherche hybride : mots + sens (bge-m3 via Ollama) + votre propre historique d'utilisation, fusionnés par Reciprocal Rank Fusion.
- Oubli avec renforcement (ACT-R) : ce que vous utilisez remonte, ce que vous n'utilisez pas descend. Rien n'est masqué ni supprimé.
- Activation des voisins : quand un agent charge le contexte, les documents liés aux plus pertinents viennent avec.
- Consolidation : les agents proposent un fait, une décision, un guide ou un concept à partir de 1 à 10 épisodes ; une personne le valide.

**Agents**
- Serveur MCP sur `/mcp` avec 17 outils, 2 prompts et des instructions intégrées qui indiquent à l'agent quand chercher et quand enregistrer.
- Clés personnelles limitées aux projets choisis, en lecture seule ou en lecture-écriture.
- Hooks pour Claude Code et plugin pour Hermes : contexte au démarrage, documents pertinents à chaque message, et un filet de sécurité lors de la compaction, à la fin d'un sous-agent et à la fermeture de la session.
- Si Atlas ne répond pas, l'agent continue sans lui.

**Auto-hébergé**
- Une seule image Docker avec le serveur, l'application web et le kit des agents. Fichier Compose avec `app`, `db` et `ollama`.
- Les embeddings sont calculés par votre propre Ollama : aucun service d'IA tiers n'est appelé.
- Les migrations de la base s'appliquent au démarrage. En développement, PGlite remplace PostgreSQL : pas besoin de Docker.

<a id="screenshots"></a>
## Captures d'écran

> L'interface web est pour l'instant en espagnol.

| | |
|---|---|
| <img src=".github/assets/screenshots/home.png" alt="Accueil" width="100%"><br>**Accueil** · votre cerveau personnel, vos projets et ce qu'on a partagé avec vous | <img src=".github/assets/screenshots/graph.png" alt="Graphe" width="100%"><br>**Graphe** · documents et liens typés entre projets |
| <img src=".github/assets/screenshots/document.png" alt="Document" width="100%"><br>**Document** · liens, sources et suggestions | <img src=".github/assets/screenshots/search.png" alt="Recherche" width="100%"><br>**Recherche** · mots et sens dans un seul champ |
| <img src=".github/assets/screenshots/agents.png" alt="Connecter des agents" width="100%"><br>**Connecter des agents** · clés et commandes à copier-coller | <img src=".github/assets/screenshots/inbox.png" alt="Propositions" width="100%"><br>**Propositions** · synthèses proposées par les agents |
| <img src=".github/assets/screenshots/sessions.png" alt="Sessions de vos agents" width="100%"><br>**Sessions de vos agents** · ce que vous leur avez demandé, visible de vous seul | <img src=".github/assets/screenshots/mobile.png" alt="Mobile" width="100%"><br>**Mobile** · la même application sur téléphone |

<a id="how-it-works"></a>
## Fonctionnement

### Architecture

```mermaid
flowchart LR
  subgraph clients["Les postes de votre équipe"]
    CC["Claude Code<br/>+ hooks Atlas"]
    HE["Hermes<br/>+ plugin atlas"]
    OT["Autres clients MCP"]
    BR["Navigateur"]
  end
  subgraph server["Votre serveur"]
    APP["Serveur Atlas (Fastify)<br/>/mcp · /api · /kit · application web"]
    DB[("PostgreSQL + pgvector")]
    OL["Ollama · bge-m3"]
  end
  CC -->|"MCP sur HTTP · clé Bearer"| APP
  HE -->|"MCP sur HTTP · clé Bearer"| APP
  OT -->|"MCP sur HTTP · clé Bearer"| APP
  BR -->|"HTTPS · cookie de session"| APP
  APP --> DB
  APP -->|"embeddings"| OL
```

### Quand le savoir est enregistré

L'agent enregistre un épisode dès qu'il se passe quelque chose qui mérite d'être gardé. Les hooks et le plugin ajoutent un filet de sécurité qui ne dépend pas de la mémoire de l'agent.

```mermaid
sequenceDiagram
  actor P as Personne
  participant A as Agent
  participant H as Hook ou plugin
  participant S as Atlas
  H->>S: project_resolve, session_start, context_get
  S-->>H: épinglé, stable, derniers épisodes, voisins
  H-->>A: contexte au démarrage de la session
  P->>A: demande
  H->>S: trail_add (historique privé)
  H->>S: document_search (les 3 premiers)
  H-->>A: documents pertinents
  A->>S: episode_save dès qu'il y a une décision, une correction, un bug corrigé, une découverte ou une piste abandonnée
  Note over S: Les épisodes vont au projet lié au dépôt,<br/>sinon au cerveau personnel
  H->>S: trail_add lors de la compaction et à la fin d'un sous-agent
  H->>S: session_end avec un résumé à la fermeture
  Note over S: Demandes et résumés restent dans l'historique privé,<br/>jamais dans un projet
```

### Droits d'accès

```mermaid
flowchart TD
  ACC["Compte<br/>(sur invitation)"]
  ACC --> PB["Cerveau personnel<br/>son titulaire uniquement, jamais partagé,<br/>pas même avec l'administration"]
  ACC --> PR["Projet<br/>titulaire + droits de lecture ou d'écriture"]
  PR --> DOC["Document<br/>hérite des accès du projet,<br/>ou a ses propres droits,<br/>ou est public pour tous les comptes"]
  ACC --> KEY["Clé d'agent<br/>projets choisis + lecture ou écriture"]
  KEY -.->|"jamais plus que ce que le compte peut lire"| PR
```

### Recherche

```mermaid
flowchart LR
  Q["Requête"] --> VIS["Uniquement les documents<br/>visibles par le lecteur"]
  VIS --> W["Mots<br/>plein texte PostgreSQL"]
  VIS --> M["Sens<br/>cosinus bge-m3"]
  W --> ACT["Activation<br/>score ACT-R du lecteur"]
  M --> ACT
  W --> RRF["RRF<br/>somme de 1/(60 + rang)"]
  M --> RRF
  ACT --> RRF
  RRF --> R["Résultats<br/>épinglés en premier"]
```

<a id="quick-start"></a>
## Démarrage rapide avec Docker Compose

> Testé de bout en bout avec Docker Compose sur une machine vierge : build, contrôle de santé, compte administrateur, MCP (17 outils), vecteurs dans pgvector et recherche par le sens. Le déploiement sur Coolify n'a pas encore été testé ; n'hésitez pas à signaler tout problème.

Il vous faut Docker avec Compose, de la place pour le modèle d'embeddings (environ 1,2 Go) et, pour un usage réel, un domaine en HTTPS (les cookies de session sont `Secure`).

**1. Récupérez le code et créez le `.env`.** `compose.yaml` est écrit pour Coolify, qui génère lui-même `SERVICE_PASSWORD_POSTGRES`. Avec un simple `docker compose`, définissez-le vous-même :

```bash
git clone https://github.com/sicora-dev/Atlas.git
cd Atlas
cat > .env <<'EOF'
# L'adresse utilisée par les personnes et les agents, sans barre oblique finale
PUBLIC_ORIGIN=http://localhost:3000
# Mot de passe de la base (Coolify le génère ; ici, n'importe quelle longue chaîne aléatoire)
SERVICE_PASSWORD_POSTGRES=replace-with-a-long-random-string
EOF
```

**2. Publiez le port.** Le fichier Compose se contente d'un `expose` du port 3000, car le proxy de Coolify se place devant. Pour joindre l'application directement, ajoutez un `compose.override.yaml` (Docker Compose le fusionne automatiquement) :

```yaml
services:
  app:
    ports:
      - "127.0.0.1:3000:3000"
```

**3. Lancez-le.**

```bash
docker compose up -d --build
curl http://localhost:3000/api/salud    # → {"ok":true}
```

Au premier démarrage, `ollama` télécharge `bge-m3:567m` (environ 1,2 Go). Pendant ce temps, Atlas enregistre et cherche déjà par mots ; ce qui est enregistré entre-temps est indexé par le sens dès que le modèle répond (le serveur réessaie chaque minute).

**4. Créez le premier compte administrateur** (une seule fois, depuis la console ; il n'y a pas d'inscription publique). Le mot de passe est demandé sans être affiché :

```bash
docker compose exec app node dist/src/consola.js crear-admin --email you@example.com --nombre "Your Name"
```

La commande affiche `Cuenta de administración creada: you@example.com`. Ouvrez `PUBLIC_ORIGIN` dans le navigateur, connectez-vous et invitez votre équipe depuis **Administración** (chaque lien d'invitation ne sert qu'une fois et expire au bout de 72 heures). Si quelqu'un oublie son mot de passe :

```bash
docker compose exec app node dist/src/consola.js enlace-contrasena --email you@example.com
```

**Sauvegardes.** Tout ce qui compte se trouve dans le volume `atlas-db` :

```bash
docker compose exec db pg_dump -U atlas -d atlas -Fc -f /tmp/atlas.dump
docker compose cp db:/tmp/atlas.dump ./atlas.dump
```

### Déployer sur Coolify

1. **New Resource** → votre copie de ce dépôt → **Docker Compose**, en gardant `compose.yaml`.
2. Dans **Environment Variables**, définissez `PUBLIC_ORIGIN` (par exemple `https://atlas.example.com`, sans barre oblique finale). Ne touchez pas à `SERVICE_PASSWORD_POSTGRES` : Coolify le génère.
3. Dans **Domains**, attribuez ce même domaine au service `app`, port interne **3000**. `db` et `ollama` n'ont pas de domaine.
4. **Deploy**. Vérifiez que les logs de `app` affichent `Atlas escucha en …` et que `https://atlas.example.com/api/salud` renvoie `{"ok":true}`.
5. Dans le **Terminal** du service `app` : `node dist/src/consola.js crear-admin --email you@example.com --nombre "Your Name"`.

Pour mettre à jour, un **Redeploy** suffit : les migrations s'appliquent au démarrage.

<a id="connect-agents"></a>
## Connecter vos agents

Chaque personne crée une clé dans l'application web, sous **Conectar agentes** (connecter des agents) : un nom, les projets autorisés, et lecture seule ou lecture-écriture. La clé (`cb_` suivi de 43 caractères) n'est affichée qu'une fois. La même page fournit les commandes ci-dessous avec l'adresse de votre serveur déjà renseignée.

Pour que l'agent sache dans quel projet il se trouve, reliez chaque projet à son dépôt dans l'application web (l'adresse donnée par `git remote get-url origin`). Hors d'un dépôt relié, l'agent utilise le cerveau personnel.

### Claude Code

```bash
# 1. Dans ~/.zshrc ou ~/.bashrc : la clé reste dans votre environnement, jamais dans un fichier du projet
export ATLAS_URL="https://atlas.example.com"
export ATLAS_CLAVE="paste-your-key-here"
claude mcp add --transport http --scope user atlas https://atlas.example.com/mcp --header 'Authorization: Bearer ${ATLAS_CLAVE}'

# 2. Rappel automatique : téléchargez le hook et copiez le bloc « hooks » dans ~/.claude/settings.json
mkdir -p ~/.claude/atlas && curl -fsS https://atlas.example.com/kit/claude-code/atlas-gancho.mjs -o ~/.claude/atlas/atlas-gancho.mjs
curl -fsS https://atlas.example.com/kit/claude-code/hooks.json
```

Les guillemets simples comptent : c'est Claude Code qui développe `${ATLAS_CLAVE}` à la connexion. Le hook (Node 22 ou plus, sans dépendances) intervient sur ces événements :

| Événement | Ce qu'il fait |
|---|---|
| `SessionStart` (`startup`, `resume`, `clear`, `compact`) | Trouve le projet à partir du dépôt, ouvre une session et injecte son contexte |
| `UserPromptSubmit` | Note la demande dans votre historique privé et ajoute les 3 documents les plus pertinents |
| `PreCompact` | Enregistre un résumé dans votre historique privé avant la compaction |
| `SubagentStop` | Enregistre le résultat du sous-agent dans votre historique privé |
| `Stop` | Après 10 demandes sans aucun `episode_save`, rappelle une fois à l'agent d'enregistrer ce qui manque |
| `SessionEnd` | Ferme la session avec un résumé dans votre historique privé |

L'ensemble du hook dispose de 3 secondes. Si Atlas ne répond pas, il se termine sans rien dire et attend 60 secondes avant de réessayer.

**3. Dites à l'agent de s'en servir.** Collez ceci dans le `CLAUDE.md` du projet (sans la clé). Le kit le fournit en espagnol, tel quel :

```markdown
## Atlas
Usa Atlas (servidor MCP «atlas»): busca antes de decidir y guarda las decisiones en el momento.
Al cerrar, usa el prompt cerrar_sesion.
```

**4. Vérifiez.** Ouvrez Claude Code dans un dépôt relié et demandez : *« Que sait Atlas de ce projet ? »*

### Hermes

```bash
# 1. Serveur MCP : répondez « oui » à la question sur l'authentification et collez votre clé.
#    Hermes la stocke dans ~/.hermes/.env sous le nom MCP_ATLAS_API_KEY.
hermes mcp add atlas --url https://atlas.example.com/mcp

# 2. Rappel automatique : le plugin « atlas »
mkdir -p ~/.hermes/plugins/atlas
curl -fsS https://atlas.example.com/kit/hermes/atlas/__init__.py -o ~/.hermes/plugins/atlas/__init__.py
curl -fsS https://atlas.example.com/kit/hermes/atlas/plugin.yaml -o ~/.hermes/plugins/atlas/plugin.yaml
echo 'ATLAS_URL=https://atlas.example.com' >> ~/.hermes/.env
hermes plugins enable atlas
```

Le plugin ne remplace pas votre fournisseur de mémoire (Hermes n'en accepte qu'un) : c'est un plugin autonome qui fonctionne à côté, via les hooks `pre_llm_call`, `post_llm_call`, `subagent_stop`, `post_compaction` et `on_session_finalize`. Chaque hook dispose de 2 secondes. Ajoutez le même texte que ci-dessus dans le `AGENTS.md` du projet.

Pour changer de clé (par exemple pour une clé en lecture seule), révoquez l'ancienne dans l'application web et remplacez `MCP_ATLAS_API_KEY` dans `~/.hermes/.env`. Hermes se reconnecte avec la nouvelle clé en 30 secondes au plus, sans redémarrer le gateway.

### N'importe quel client MCP

- URL : `https://atlas.example.com/mcp` (Streamable HTTP, sans état)
- En-tête : `Authorization: Bearer <votre clé>`
- Les navigateurs d'une autre origine sont refusés : si un en-tête `Origin` est envoyé, il doit être égal à `PUBLIC_ORIGIN`.

```bash
curl -s https://atlas.example.com/mcp \
  -H "Authorization: Bearer $ATLAS_CLAVE" \
  -H 'content-type: application/json' \
  -H 'accept: application/json, text/event-stream' \
  -H 'mcp-protocol-version: 2025-06-18' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

<a id="mcp-reference"></a>
## Référence MCP

À la connexion, le serveur envoie des `instructions` (moins de 2 000 caractères) qui expliquent à l'agent comment travailler : trouver le projet, lire le contexte, chercher avant de décider, enregistrer sur le moment, ne jamais enregistrer de secrets, proposer des synthèses et fermer la session. La description de chaque outil commence par *« Cuándo usarla: »* (quand l'utiliser). Les textes destinés à l'agent sont en espagnol.

<details>
<summary><b>Outils (17)</b></summary>

| Outil | Accès | Ce qu'il fait | Quand l'agent s'en sert |
|---|---|---|---|
| `project_list` | lecture | Liste les projets lisibles avec cette clé, avec votre niveau d'accès | Pour savoir quels projets sont disponibles |
| `project_resolve` | lecture | Associe une URL `git remote` à un projet ; à défaut, le cerveau personnel | Au début d'une session dans un dépôt |
| `document_search` | lecture | Recherche hybride avec filtres par projet et par type ; paginée (`limit` de 1 à 50, 20 par défaut) | Avant de décider ou de répondre, et quand la personne évoque quelque chose de passé |
| `document_get` | lecture | Lit un document complet avec ses sources ; compte comme une utilisation | Pour lire un document trouvé par une recherche ou dans le contexte |
| `graph_neighbors` | lecture | Liste les liens d'un document, filtrables par type | Avant de modifier un document, pour voir ce qui en dépend |
| `association_suggest` | lecture | Jusqu'à 5 documents proches dans d'autres projets, avec la raison ; ne crée aucun lien | Après avoir enregistré quelque chose d'important |
| `context_get` | lecture | Épinglés, stables, derniers épisodes, voisins et votre historique privé récent pour un projet | Au début d'une tâche, ou en la reprenant |
| `document_create` | écriture | Crée un document de n'importe quel type | Pour enregistrer un savoir stable ou une note qui ne relève pas de cette session |
| `document_update` | écriture | Modifie titre, texte ou étiquettes sur le `revision_id` en vigueur (`CONFLICT` s'il a changé) | Pour corriger un document |
| `link_create` | écriture | Crée un lien typé entre deux documents | Quand un document dépend d'un autre, en fait partie, le contredit ou le remplace |
| `link_remove` | écriture | Supprime un lien typé | Quand un lien n'est plus vrai |
| `memory_mark_used` | écriture | Enregistre une utilisation (augmente son activation pour vous) | Quand un document a vraiment servi |
| `consolidation_propose` | écriture | Propose un fait, une décision, un guide ou un concept à partir de 1 à 10 épisodes d'un projet | Quand plusieurs épisodes enseignent la même chose |
| `session_start` | écriture | Ouvre une session et choisit où les épisodes sont enregistrés | Au début, après `project_resolve` |
| `episode_save` | écriture | Enregistre un épisode ; le même `topic` dans la même session le met à jour | Dès qu'il y a une décision, une correction, une préférence, un bug corrigé, une découverte ou une piste abandonnée |
| `trail_add` | écriture | Ajoute du texte à votre historique privé | Appelé par le hook ou le plugin à chaque demande |
| `session_end` | écriture | Ferme la session ; le résumé va dans votre historique privé | À la fin de la session |

Une clé en lecture seule ne voit pas les outils d'écriture dans `tools/list`, et en appeler un renvoie `FORBIDDEN`. Les erreurs reviennent avec `isError` et `{"error": "NOT_FOUND" | "FORBIDDEN" | "CONFLICT" | "INVALID" | "INTERNAL"}`. Ce que vous ne pouvez pas lire répond exactement comme ce qui n'existe pas (`NOT_FOUND`).

</details>

<details>
<summary><b>Prompts (2) et ressources</b></summary>

| Prompt | Ce qu'il fait |
|---|---|
| `cerrar_sesion` | Ferme la session : enregistre ce qui reste avec `episode_save`, puis appelle `session_end` avec Objectif, Fait, Décidé et En attente |
| `consolidar` | Consolide : cherche des épisodes et, si 1 à 10 enseignent la même chose, appelle `consolidation_propose` |

Le serveur n'expose aucune ressource MCP.

</details>

<a id="examples"></a>
## Exemples

Toutes les données ci-dessous sont fictives.

### Un agent qui connaît déjà le projet

Ana ouvre Claude Code dans `acme/checkout`. Avant même qu'elle ne tape quoi que ce soit, le hook `SessionStart` injecte ceci (sortie littérale ; le hook écrit ses titres en espagnol) :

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

> **Ana :** Ajoute des nouvelles tentatives au gestionnaire de webhooks Stripe.
>
> **Agent :** La semaine dernière, l'équipe a décidé de dédoublonner les événements Stripe par `event.id` dans `processed_events`, et a écarté le verrouillage par `order_id`, qui provoquait des interblocages sous charge. J'ajoute les nouvelles tentatives par-dessus cette table, sans verrou, en gardant l'index unique comme garde-fou.
>
> *(…l'agent l'implémente, puis appelle `episode_save` avec le topic `stripe-webhook-retries`)*

Bruno, qui a accès au projet en lecture, retrouve le même contexte dans sa propre session le lendemain matin.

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

Résultat (`structuredContent`). Un nouvel appel avec le même `topic` dans la même session met à jour le même document et renvoie `"created": false` :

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

`match` indique quelle liste a trouvé le document : `palabras` (mots), `significado` (sens) ou `ambos` (les deux).

<a id="configuration"></a>
## Configuration

<details>
<summary><b>Serveur</b></summary>

| Variable | Défaut | Description |
|---|---|---|
| `PUBLIC_ORIGIN` | — (obligatoire) | Adresse publique, `http(s)://hôte[:port]`, sans barre oblique finale. Sert aux liens d'invitation, au kit des agents et au contrôle de l'`Origin` sur `/mcp` |
| `DATABASE_URL` | — | PostgreSQL avec pgvector. Celle-ci ou `PGLITE_DIR` est obligatoire |
| `PGLITE_DIR` | — | Dossier de données PGlite (développement). Son dossier parent doit exister |
| `PORT` | `3000` | Port HTTP |
| `HOST` | `0.0.0.0` | Adresse d'écoute |
| `OLLAMA_URL` | `http://127.0.0.1:11434` | Serveur Ollama pour les embeddings (`http://ollama:11434` dans le Compose) |
| `SERVICE_PASSWORD_POSTGRES` | généré par Coolify | Mot de passe de la base utilisé par `compose.yaml` ; avec un simple `docker compose`, à mettre dans `.env` |

Figé dans le code, non configurable : le modèle `bge-m3:567m` (1 024 dimensions), le seuil des suggestions 0,64, le plancher de recherche 0,415 et sa marge 0,05, la reprise de l'indexation en attente toutes les 60 secondes, la fermeture des sessions d'agent après 4 heures d'inactivité, et des requêtes limitées à 1 Mio.

</details>

<details>
<summary><b>Clients</b></summary>

| Variable | Utilisée par | Description |
|---|---|---|
| `ATLAS_URL` | hook Claude Code, plugin Hermes | Adresse d'Atlas |
| `ATLAS_CLAVE` | hook Claude Code, plugin Hermes | Votre clé MCP |
| `MCP_ATLAS_API_KEY` | plugin Hermes | La clé telle que l'enregistre `hermes mcp add atlas` ; utilisée si `ATLAS_CLAVE` est absente |
| `HERMES_HOME` | plugin Hermes | Dossier du profil hors de Hermes (par défaut `~/.hermes`) |
| `CEREBRO_URL`, `CEREBRO_CLAVE`, `MCP_CEREBRO_API_KEY` | hook Claude Code, plugin Hermes | Anciens noms, encore lus si les `ATLAS_*` sont absents |

Le plugin Hermes lit d'abord les secrets du profil Hermes, puis le `.env` du dossier du profil.

</details>

<details>
<summary><b>Développement de l'application web</b></summary>

| Variable | Défaut | Description |
|---|---|---|
| `VITE_API` | — | `falsa` compile l'application web avec des données d'exemple (ou `?falsa=1` dans l'adresse) |
| `CEREBRO_URL` | `http://127.0.0.1:3412` | Serveur vers lequel `web/vite.real.config.ts` relaie `/api`, `/mcp` et `/kit` |

</details>

<a id="privacy-security"></a>
## Confidentialité et sécurité

- **Ce que personne d'autre ne voit.** Votre cerveau personnel n'est lisible que par vous. Il ne peut être ni partagé ni publié, et le rôle d'administration ne donne accès au contenu de personne : il ne gère que les invitations et les comptes. Votre historique privé (les demandes faites à vos agents et les résumés de session) n'appartient qu'à vous. Comme pour tout service auto-hébergé, la personne qui exploite le serveur et ses sauvegardes a accès à la base.
- **Caché équivaut à inexistant.** Un document que vous ne pouvez pas lire répond exactement comme un document qui n'existe pas. La visibilité est filtrée avant la recherche, le tri, la limite, le comptage, les suggestions et le graphe, et un lien n'apparaît que si vous pouvez lire ses deux extrémités.
- **Clés et mots de passe stockés sous forme d'empreinte.** Les clés MCP sont 32 octets aléatoires, affichées une fois et stockées sous forme d'empreinte SHA-256 ; de même pour les sessions web et les liens à usage unique. Les mots de passe utilisent scrypt (N = 2¹⁴, r = 8, p = 5). Le cookie de session est `httpOnly`, `Secure` et `SameSite=Lax`. La révocation d'une clé prend effet dès l'appel suivant.
- **Nettoyage de ce qu'écrivent les agents.** Tout ce qui se trouve entre `<private>` et `</private>` est retiré avant l'enregistrement (une balise non fermée retire tout ce qui suit), et les hooks le retirent aussi des recherches. Dans tout ce qu'écrit un agent, ce qui ressemble à un secret est remplacé par `[oculto]` : clés privées, clés Atlas, jetons GitHub, AWS, `sk-` façon OpenAI, Stripe et Slack, mots de passe dans les URL, en-têtes `Authorization`, variables `*PASSWORD=` et affectations de `password` ou `api_key`. Dans l'application web, seul `<private>` est retiré : le reste est ce que la personne a saisi.
- **L'historique privé.** Chaque demande faite à un agent est conservée dans votre historique, pour que rien ne se perde si une session est interrompue. Il n'entre jamais dans la recherche, le graphe ni un projet ; vous seul le voyez (dans **Sesiones de tus agentes**, au sein de votre cerveau personnel), et vos propres agents reçoivent vos 5 dernières entrées pour un projet dans `context_get`.
- **Autres mesures.** `/mcp` refuse les en-têtes `Origin` étrangers (protection contre le DNS rebinding), toutes les réponses portent `Cache-Control: no-store`, et le dernier compte administrateur actif ne peut pas être désactivé.

<a id="memory-model"></a>
## Le modèle de mémoire

Atlas reprend quelques idées bien étudiées de la mémoire humaine. Aucune ne masque ni ne supprime quoi que ce soit : elles ne changent que l'ordre dans lequel les choses reviennent.

**Épisodes et savoir stable.** Ce qui se passe pendant le travail est enregistré comme `episodio` (mémoire épisodique). Ce qui est acquis durablement est un `hecho`, une `decision`, une `guia` ou un `concepto`. `context_get` renvoie les deux, séparément.

**Oubli avec renforcement (ACT-R).** Chaque personne a sa propre activation pour chaque document, d'après l'équation d'apprentissage de niveau de base d'ACT-R (Anderson et Schooler, 1991) :

$$B_i = \ln\Big(\sum_j t_j^{-d}\Big), \qquad d = 0.5$$

où *t<sub>j</sub>* est le temps en secondes depuis chaque utilisation (au moins 1 s) et *d* = 0,5 le déclin standard de la littérature ACT-R. Ouvrir un document (web ou `document_get`) et `memory_mark_used` comptent comme utilisations ; le créer, le modifier ou apparaître dans une liste de résultats, non. L'activité d'une personne ne change jamais l'ordre d'une autre. Les documents épinglés passent toujours en premier.

**Consolidation.** Les agents proposent une synthèse à partir de 1 à 10 épisodes d'un même projet (`consolidation_propose`). Elle attend dans **Propuestas**, la boîte de réception des personnes qui peuvent écrire dans le projet et lire toutes ses sources. La personne qui la valide (en la retouchant au besoin) en devient l'autrice ; le nouveau document hérite des droits du projet et reçoit un lien `se_basa_en` vers chaque épisode. Une supposition d'agent ne devient jamais un fait sans qu'une personne l'ait vue.

**Activation des voisins.** Dans `context_get`, les trois premiers documents (épinglés, puis stables, puis épisodes) servent de graines. Chaque document visible à un lien de distance reçoit 1/(60 + rang de la graine) ; jusqu'à 3 voisins sont renvoyés, chacun avec sa raison (`enlazado con "<titre>" (<type de lien>)`).

**Recherche par le sens, avec des valeurs mesurées.** La recherche fusionne trois listes classées par Reciprocal Rank Fusion (Cormack, Clarke et Büttcher, 2009 ; k = 60) : mots (plein texte PostgreSQL, jusqu'à 200), sens (bge-m3, les 20 plus proches) et l'activation du lecteur. Les valeurs ont été mesurées, pas devinées ([seuil](docs/plan/medidas/umbral.md), [recherche](docs/plan/medidas/busqueda.md)) :

| Valeur | Usage | Comment elle a été mesurée |
|---|---|---|
| Seuil de similarité **0,64** | Suggestions entre projets (« dit la même chose autrement ») | 60 paires synthétiques en espagnol : meilleur F1, 0,879 (précision 0,806, rappel 0,967), à 0,6405 |
| Plancher **0,415** + marge **0,05** | Un résultat entre dans la liste « sens » si son cosinus est ≥ 0,415 et à moins de 0,05 du meilleur | 15 documents, 55 requêtes (37 avec réponse, 18 sans rapport) : la requête sans rapport la plus haute a atteint 0,4108 ; la réponse la plus basse sans mot commun commençait à 0,4223 ; aucune réponse n'était à plus de 0,0366 du meilleur |

<a id="development"></a>
## Développement

Prérequis : Node 26 (la version de l'image Docker), Python 3 pour les tests du plugin Hermes et, en option, Ollama avec `bge-m3:567m` pour la recherche par le sens.

```bash
npm ci
bash scripts/check.sh        # types, tests unitaires, tests du plugin Hermes et build de l'application web
bash scripts/aceptacion.sh   # les 20 scénarios d'acceptation
```

Les tests utilisent PGlite et un embedder factice et déterministe ; le seul test qui appelle un vrai Ollama est ignoré si Ollama ne tourne pas.

**Le lancer en local avec PGlite** (sans Docker ni PostgreSQL) :

```bash
npx tsc -p tsconfig.json && npx vite build
mkdir -p .datos
export PUBLIC_ORIGIN=http://localhost:3000 PGLITE_DIR=.datos/pglite
node dist/src/consola.js crear-admin --email you@example.com --nombre "Your Name"
node dist/src/servidor.js    # affiche « Atlas escucha en … »
```

Avec PGlite, lancez les commandes de console serveur arrêté : PGlite n'accepte pas deux processus sur le même dossier.

```text
.
├── src/
│   ├── servidor.ts     # point d'entrée : lit l'environnement, écoute, réindexe chaque minute
│   ├── consola.ts      # crear-admin, enlace-contrasena
│   ├── app.ts          # migrations + routes Fastify
│   ├── acceso/         # le module d'accès unique : qui lit et écrit quoi
│   ├── bd/             # connexion PGlite ou pg, migrations
│   ├── cuentas/        # mots de passe, liens à usage unique, sessions, clés MCP
│   ├── dominio/        # documents, liens, recherche, graphe, contexte, sessions, kit
│   ├── http/           # routes de l'API web
│   └── mcp/            # serveur MCP, outils, instructions et prompts
├── web/                # application web Preact + Vite
├── kit/                # hook Claude Code et plugin Hermes, servis sur /kit/
├── tests/              # tests unitaires, d'acceptation, d'intégration et du plugin Hermes
├── scripts/            # check.sh, aceptacion.sh, medir-umbral.ts
├── compose.yaml
└── Dockerfile
```

<a id="limits-roadmap"></a>
## Limites connues et feuille de route

- **L'espagnol d'abord.** L'interface web n'existe aujourd'hui qu'en espagnol. Il en va de même pour les textes que reçoit l'agent (instructions, descriptions des outils, prompts, sortie du hook) et pour les identifiants des types de documents et de liens. La recherche par mots utilise la configuration texte espagnole de PostgreSQL ; la recherche par le sens (bge-m3) est multilingue.
- **Phrases très courtes.** Quand les documents sont très courts (un titre et une phrase), des requêtes qui ne partagent aucun mot avec la réponse peuvent échapper à la recherche par le sens : 2 des 27 requêtes mesurées avec réponse (« sueldo », 0,3871, et « recuperar lo que se borró », 0,3572). La recherche par mots trouve toujours le document dès qu'un mot correspond. Les marges mesurées sont faibles et le corpus est synthétique.
- **Hermes ne peut pas relancer l'agent à la fermeture.** `on_session_finalize` ne devient jamais un tour du modèle : le plugin ne peut donc pas demander à l'agent d'enregistrer ce qui manque. L'enregistrement sur le moment et le rappel après une compaction compensent.
- **Déploiement sur Coolify pas encore testé.** L'image Docker et le fichier Compose ont tourné de bout en bout en local (pgvector, Ollama avec `bge-m3:567m`, MCP et recherche) ; le premier vrai déploiement sur Coolify reste à faire.
- **Montée en charge.** La visibilité est calculée à chaque requête et la recherche par le sens est exacte (pas d'index HNSW), pour que rien ne soit classé avant d'être filtré. Cela devrait convenir pour des dizaines de milliers de documents ; au-delà, rien n'a été mesuré.

Hors du périmètre de la v1 : synchronisation ou export vers d'autres équipes, import d'anciennes mémoires, pièces jointes et PDF, chat hébergé, publication automatique.

<a id="acknowledgements"></a>
## Remerciements

- **[rsc-brain](https://github.com/ericrisco/rsc-brain)** (MIT, Eric Risco), qui a inspiré les documents typés et la consolidation par propositions validées par une personne. Le code du graphe d'Atlas est original.
- **[Engram](https://github.com/Gentleman-Programming/engram)**, qui a inspiré les hooks qui enregistrent sur le moment et autour de la compaction.
- J. R. Anderson et L. J. Schooler, « Reflections of the environment in memory », *Psychological Science* 2(6), 1991, à la base du modèle d'activation.
- G. V. Cormack, C. L. A. Clarke et S. Büttcher, « Reciprocal Rank Fusion outperforms Condorcet and individual rank learning methods », SIGIR 2009.
- Les polices **IBM Plex** et **Fraunces**, sous licence SIL Open Font License 1.1 (textes de licence dans [`web/public/fonts/`](web/public/fonts/)).

<a id="license"></a>
## Licence

[MIT](LICENSE) © 2026 sicora. Utilisez-le pour ce que vous voulez.
