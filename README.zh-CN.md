<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/banner-dark.png">
    <img src=".github/assets/banner-light.png" alt="Atlas">
  </picture>
</p>

<p align="center"><strong>为团队及其 AI 智能体打造的共享记忆</strong></p>

<p align="center">
  <a href="README.md">English</a> · <a href="README.es.md">Español</a> · <a href="README.fr.md">Français</a> · <a href="README.ru.md">Русский</a> · <b>中文</b>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="许可证：MIT">
  <img src="https://img.shields.io/badge/MCP-HTTP-6f42c1.svg" alt="基于 HTTP 的 MCP">
  <img src="https://img.shields.io/badge/self--hosted-yes-2ea44f.svg" alt="自托管">
  <img src="https://img.shields.io/badge/Node-26-339933.svg?logo=nodedotjs&logoColor=white" alt="Node 26">
  <img src="https://img.shields.io/badge/PostgreSQL-pgvector-4169E1.svg?logo=postgresql&logoColor=white" alt="PostgreSQL + pgvector">
  <img src="https://img.shields.io/badge/Ollama-bge--m3-000000.svg?logo=ollama&logoColor=white" alt="Ollama 与 bge-m3">
</p>

## 目录

- [Atlas 是什么](#what-is-atlas)
- [功能](#features)
- [截图](#screenshots)
- [工作原理](#how-it-works)
- [使用 Docker Compose 快速上手](#quick-start)
- [连接智能体](#connect-agents)
- [MCP 参考](#mcp-reference)
- [示例](#examples)
- [配置](#configuration)
- [隐私与安全](#privacy-security)
- [记忆模型](#memory-model)
- [开发](#development)
- [已知限制与路线图](#limits-roadmap)
- [致谢](#acknowledgements)
- [许可证](#license)

<a id="what-is-atlas"></a>
## Atlas 是什么

Atlas 是一套部署在你自己服务器上的记忆系统，由团队成员和他们的 AI 智能体共同使用。它为人提供 Web 应用，为智能体提供 MCP 服务器：每个人接入自己的智能体（Claude Code、Hermes 或任何 MCP 客户端），大家基于同一份上下文工作。知识以带类型、可互相链接的文档形式存放在各个项目中，权限可以按项目或按文档设置，每个人还有一个只属于自己的私人大脑。

**为什么要做它。** 智能体的每次会话都从零开始。决策、修好的 bug、失败的尝试以及大家的偏好，都会在会话之间、成员之间流失。Atlas 把这些知识集中存放，在智能体动手规划之前交还给它，并在新知识出现的那一刻就保存下来，不需要任何人刻意去记。

<a id="features"></a>
## 功能

**团队与权限**
- 仅限邀请注册：一次性链接，72 小时后失效。第一个管理员账号通过服务器控制台创建。
- 每个账号都有一个私人大脑，其他人无法读取，管理员也不例外。
- 项目可以按只读或读写共享；单篇文档可以共享给某个人；文档也可以公开给所有活跃账号。
- 每个请求都会在数据库中重新校验权限，因此撤销授权或密钥从下一次调用起立即生效。

**文档与图谱**
- 六种文档类型：`episodio`（片段）、`nota`（笔记）、`hecho`（事实）、`decision`（决策）、`guia`（指南）和 `concepto`（概念）。
- 带类型的链接，也可以跨项目：`relaciona`、`depende_de`、`parte_de`、`contradice`、`sustituye` 和 `se_basa_en`。
- 交互式图谱，展示你能读取的一切（每个视图最多 500 个节点、2,000 条链接）。
- 带冲突检测的修订，以及跨项目推荐，并说明两篇文档为什么看起来相关。

**记忆**
- 混合检索：关键词 + 语义（Ollama 上的 bge-m3）+ 你自己的使用记录，用 Reciprocal Rank Fusion 融合。
- 带强化的遗忘（ACT-R）：常用的内容上浮，不用的内容下沉。不会隐藏或删除任何东西。
- 邻居激活：智能体加载上下文时，与最相关文档相连的文档也会一并带出。
- 知识巩固：智能体根据 1 到 10 个片段提出一条事实、决策、指南或概念，由人来确认。

**智能体**
- `/mcp` 上的 MCP 服务器：17 个工具、2 个提示词，以及内置的说明，告诉智能体何时检索、何时保存。
- 个人密钥，可限定在指定项目内，权限为只读或读写。
- Claude Code 钩子和 Hermes 插件：会话开始时注入上下文，每条消息附上相关文档，并在上下文压缩、子智能体结束和会话关闭时提供兜底保存。
- Atlas 不可用时，智能体照常工作。

**自托管**
- 一个 Docker 镜像，包含服务器、Web 应用和智能体接入套件。Compose 文件包含 `app`、`db` 和 `ollama`。
- 向量嵌入由你自己的 Ollama 计算，不调用任何第三方 AI 服务。
- 数据库迁移在启动时自动执行。开发时用 PGlite 代替 PostgreSQL，无需 Docker。

<a id="screenshots"></a>
## 截图

> Web 界面目前只有西班牙语版本。

| | |
|---|---|
| <img src=".github/assets/screenshots/home.png" alt="首页" width="100%"><br>**首页** · 你的私人大脑、你的项目以及别人共享给你的内容 | <img src=".github/assets/screenshots/graph.png" alt="图谱" width="100%"><br>**图谱** · 跨项目的文档和带类型的链接 |
| <img src=".github/assets/screenshots/document.png" alt="文档" width="100%"><br>**文档** · 链接、来源和推荐 | <img src=".github/assets/screenshots/search.png" alt="检索" width="100%"><br>**检索** · 关键词和语义，一个输入框搞定 |
| <img src=".github/assets/screenshots/agents.png" alt="连接智能体" width="100%"><br>**连接智能体** · 密钥和可直接复制的命令 | <img src=".github/assets/screenshots/inbox.png" alt="提案" width="100%"><br>**提案** · 智能体提出的知识总结 |
| <img src=".github/assets/screenshots/sessions.png" alt="智能体会话" width="100%"><br>**智能体会话** · 你向智能体提过的请求，仅你可见 | <img src=".github/assets/screenshots/mobile.png" alt="手机" width="100%"><br>**手机** · 在手机上使用同一个应用 |

<a id="how-it-works"></a>
## 工作原理

### 架构

```mermaid
flowchart LR
  subgraph clients["团队成员的电脑"]
    CC["Claude Code<br/>+ Atlas 钩子"]
    HE["Hermes<br/>+ atlas 插件"]
    OT["其他 MCP 客户端"]
    BR["浏览器"]
  end
  subgraph server["你的服务器"]
    APP["Atlas 服务器（Fastify）<br/>/mcp · /api · /kit · Web 应用"]
    DB[("PostgreSQL + pgvector")]
    OL["Ollama · bge-m3"]
  end
  CC -->|"基于 HTTP 的 MCP · Bearer 密钥"| APP
  HE -->|"基于 HTTP 的 MCP · Bearer 密钥"| APP
  OT -->|"基于 HTTP 的 MCP · Bearer 密钥"| APP
  BR -->|"HTTPS · 会话 cookie"| APP
  APP --> DB
  APP -->|"向量嵌入"| OL
```

### 何时保存知识

一旦出现值得保留的内容，智能体就当场保存一个片段。钩子和插件再加上一层兜底，不依赖智能体自己记得。

```mermaid
sequenceDiagram
  actor P as 用户
  participant A as 智能体
  participant H as 钩子或插件
  participant S as Atlas
  H->>S: project_resolve、session_start、context_get
  S-->>H: 置顶、稳定知识、最近片段、邻居
  H-->>A: 会话开始时的上下文
  P->>A: 请求
  H->>S: trail_add（私人记录）
  H->>S: document_search（前 3 条）
  H-->>A: 相关文档
  A->>S: 出现决策、纠正、修复、发现或失败尝试时调用 episode_save
  Note over S: 片段存入与仓库关联的项目，<br/>否则存入私人大脑
  H->>S: 上下文压缩和子智能体结束时调用 trail_add
  H->>S: 会话关闭时用 session_end 提交总结
  Note over S: 请求和总结只留在私人记录中，<br/>不会进入任何项目
```

### 权限

```mermaid
flowchart TD
  ACC["账号<br/>（仅限邀请）"]
  ACC --> PB["私人大脑<br/>仅本人可见，不可共享，<br/>管理员也看不到"]
  ACC --> PR["项目<br/>所有者 + 只读或读写授权"]
  PR --> DOC["文档<br/>继承项目权限，<br/>或有自己的授权，<br/>或对所有账号公开"]
  ACC --> KEY["智能体密钥<br/>指定项目 + 只读或读写"]
  KEY -.->|"不会超出账号本身可读的范围"| PR
```

### 检索

```mermaid
flowchart LR
  Q["查询"] --> VIS["只包含读者<br/>有权看到的文档"]
  VIS --> W["关键词<br/>PostgreSQL 全文检索"]
  VIS --> M["语义<br/>bge-m3 余弦相似度"]
  W --> ACT["激活度<br/>读者自己的 ACT-R 分数"]
  M --> ACT
  W --> RRF["RRF<br/>求和 1/(60 + 排名)"]
  M --> RRF
  ACT --> RRF
  RRF --> R["结果<br/>置顶优先"]
```

<a id="quick-start"></a>
## 使用 Docker Compose 快速上手

> 已在一台干净的机器上用 Docker Compose 完成端到端测试：构建、健康检查、管理员账号、MCP（17 个工具）、pgvector 向量以及语义检索。Coolify 部署尚未测试，遇到问题请反馈。

你需要安装带 Compose 的 Docker，为向量模型预留空间（约 1.2 GB）；正式使用时还需要一个启用 HTTPS 的域名（会话 cookie 带有 `Secure` 标记）。

**1. 获取代码并创建 `.env`。** `compose.yaml` 是为 Coolify 编写的，Coolify 会自动生成 `SERVICE_PASSWORD_POSTGRES`。直接使用 `docker compose` 时，需要自己设置：

```bash
git clone https://github.com/sicora-dev/Atlas.git
cd Atlas
cat > .env <<'EOF'
# 人和智能体访问的地址，末尾不要加斜杠
PUBLIC_ORIGIN=http://localhost:3000
# 数据库密码（Coolify 会自动生成；这里填任意足够长的随机字符串）
SERVICE_PASSWORD_POSTGRES=replace-with-a-long-random-string
EOF
```

**2. 发布端口。** Compose 文件只用 `expose` 声明了 3000 端口，因为前面由 Coolify 的代理负责转发。若要直接访问应用，添加一个 `compose.override.yaml`（Docker Compose 会自动合并）：

```yaml
services:
  app:
    ports:
      - "127.0.0.1:3000:3000"
```

**3. 启动。**

```bash
docker compose up -d --build
curl http://localhost:3000/api/salud    # → {"ok":true}
```

首次启动时，`ollama` 会下载 `bge-m3:567m`（约 1.2 GB）。在此期间 Atlas 已经可以保存文档并按关键词检索；这段时间保存的内容会在模型可用后补做语义索引（服务器每分钟重试一次）。

**4. 创建第一个管理员账号**（只需一次，且只能在控制台操作；没有公开注册）。密码输入时不会显示：

```bash
docker compose exec app node dist/src/consola.js crear-admin --email you@example.com --nombre "Your Name"
```

输出 `Cuenta de administración creada: you@example.com` 即成功。在浏览器中打开 `PUBLIC_ORIGIN`，登录后在 **Administración** 中邀请团队成员（每个邀请链接只能用一次，72 小时后失效）。有人忘记密码时：

```bash
docker compose exec app node dist/src/consola.js enlace-contrasena --email you@example.com
```

**备份。** 所有重要数据都在 `atlas-db` 卷中：

```bash
docker compose exec db pg_dump -U atlas -d atlas -Fc -f /tmp/atlas.dump
docker compose cp db:/tmp/atlas.dump ./atlas.dump
```

### 在 Coolify 上部署

1. **New Resource** → 你复制的本仓库 → **Docker Compose**，使用 `compose.yaml`。
2. 在 **Environment Variables** 中设置 `PUBLIC_ORIGIN`（例如 `https://atlas.example.com`，末尾不加斜杠）。不要改动 `SERVICE_PASSWORD_POSTGRES`，它由 Coolify 生成。
3. 在 **Domains** 中为 `app` 服务配置同一个域名，内部端口 **3000**。`db` 和 `ollama` 不需要域名。
4. **Deploy**。确认 `app` 的日志中出现 `Atlas escucha en …`，并且 `https://atlas.example.com/api/salud` 返回 `{"ok":true}`。
5. 在 `app` 服务的 **Terminal** 中执行：`node dist/src/consola.js crear-admin --email you@example.com --nombre "Your Name"`。

更新时点击 **Redeploy** 即可：迁移会在启动时自动执行。

<a id="connect-agents"></a>
## 连接智能体

每个人在 Web 应用的 **Conectar agentes**（连接智能体）页面创建密钥：填写名称，选择可用的项目，并选择只读或读写。密钥（`cb_` 加 43 个字符）只显示一次。同一页面会给出下面这些命令，并已填好你的服务器地址。

为了让智能体知道自己处于哪个项目，请在 Web 应用中把每个项目与对应的仓库关联起来（即 `git remote get-url origin` 输出的地址）。不在已关联仓库中时，智能体使用私人大脑。

### Claude Code

```bash
# 1. 写入 ~/.zshrc 或 ~/.bashrc：密钥只放在你的环境变量里，绝不写进项目文件
export ATLAS_URL="https://atlas.example.com"
export ATLAS_CLAVE="paste-your-key-here"
claude mcp add --transport http --scope user atlas https://atlas.example.com/mcp --header 'Authorization: Bearer ${ATLAS_CLAVE}'

# 2. 自动回忆：下载钩子，并把其中的 "hooks" 块复制到 ~/.claude/settings.json
mkdir -p ~/.claude/atlas && curl -fsS https://atlas.example.com/kit/claude-code/atlas-gancho.mjs -o ~/.claude/atlas/atlas-gancho.mjs
curl -fsS https://atlas.example.com/kit/claude-code/hooks.json
```

注意必须用单引号：`${ATLAS_CLAVE}` 由 Claude Code 在连接时展开。钩子（需要 Node 22 及以上，无依赖）在以下事件中运行：

| 事件 | 作用 |
|---|---|
| `SessionStart`（`startup`、`resume`、`clear`、`compact`） | 根据仓库识别项目，开启会话并注入上下文 |
| `UserPromptSubmit` | 把请求写入你的私人记录，并附上最相关的 3 篇文档 |
| `PreCompact` | 压缩上下文前，把摘要存入私人记录 |
| `SubagentStop` | 把子智能体的结果存入私人记录 |
| `Stop` | 连续 10 次请求都没有 `episode_save` 时，提醒智能体一次，把遗漏的内容保存下来 |
| `SessionEnd` | 关闭会话，并把总结存入私人记录 |

整个钩子总共只有 3 秒。Atlas 没有响应时，钩子会静默退出，并在 60 秒内不再重试。

**3. 告诉智能体去用它。** 把下面这段贴到项目的 `CLAUDE.md` 中（不含密钥）。接入套件提供的就是这段西班牙语原文：

```markdown
## Atlas
Usa Atlas (servidor MCP «atlas»): busca antes de decidir y guarda las decisiones en el momento.
Al cerrar, usa el prompt cerrar_sesion.
```

**4. 验证。** 在已关联的仓库中打开 Claude Code，问它：*“Atlas 对这个项目知道些什么？”*

### Hermes

```bash
# 1. MCP 服务器：询问是否需要认证时回答“是”，然后粘贴密钥。
#    Hermes 会把它以 MCP_ATLAS_API_KEY 的名字存入 ~/.hermes/.env。
hermes mcp add atlas --url https://atlas.example.com/mcp

# 2. 自动回忆：atlas 插件
mkdir -p ~/.hermes/plugins/atlas
curl -fsS https://atlas.example.com/kit/hermes/atlas/__init__.py -o ~/.hermes/plugins/atlas/__init__.py
curl -fsS https://atlas.example.com/kit/hermes/atlas/plugin.yaml -o ~/.hermes/plugins/atlas/plugin.yaml
echo 'ATLAS_URL=https://atlas.example.com' >> ~/.hermes/.env
hermes plugins enable atlas
```

该插件不会替换你的记忆提供方（Hermes 只允许一个）：它是一个独立插件，通过 `pre_llm_call`、`post_llm_call`、`subagent_stop`、`post_compaction` 和 `on_session_finalize` 这几个钩子与之并行工作。每个钩子有 2 秒时间。把上面同样的文字加到项目的 `AGENTS.md` 中。

如需更换密钥（例如换成只读密钥），先在 Web 应用中撤销旧密钥，再替换 `~/.hermes/.env` 中的 `MCP_ATLAS_API_KEY`。Hermes 会在 30 秒内用新密钥重新连接，无需重启 gateway。

### 任意 MCP 客户端

- URL：`https://atlas.example.com/mcp`（Streamable HTTP，无状态）
- 请求头：`Authorization: Bearer <你的密钥>`
- 来自其他源的浏览器请求会被拒绝：如果带有 `Origin` 请求头，它必须与 `PUBLIC_ORIGIN` 一致。

```bash
curl -s https://atlas.example.com/mcp \
  -H "Authorization: Bearer $ATLAS_CLAVE" \
  -H 'content-type: application/json' \
  -H 'accept: application/json, text/event-stream' \
  -H 'mcp-protocol-version: 2025-06-18' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

<a id="mcp-reference"></a>
## MCP 参考

连接时，服务器会发送 `instructions`（不到 2,000 个字符），告诉智能体该怎么工作：识别项目、阅读上下文、先检索再决策、当场保存、绝不保存机密、提出知识总结、关闭会话。每个工具的描述都以 *“Cuándo usarla:”*（何时使用）开头。面向智能体的文字均为西班牙语。

<details>
<summary><b>工具（17 个）</b></summary>

| 工具 | 权限 | 作用 | 智能体何时使用 |
|---|---|---|---|
| `project_list` | 读 | 列出该密钥可读的项目及你的访问级别 | 了解有哪些项目可用 |
| `project_resolve` | 读 | 把 `git remote` 地址映射到项目；没有关联时返回私人大脑 | 在仓库中开始会话时 |
| `document_search` | 读 | 混合检索，可按项目和类型筛选；分页（`limit` 为 1–50，默认 20） | 做决定或回答之前，以及用户提到以前的事情时 |
| `document_get` | 读 | 读取整篇文档及其来源；计为一次使用 | 阅读检索结果或上下文中出现的文档 |
| `graph_neighbors` | 读 | 列出文档的链接，可按链接类型筛选 | 修改文档之前，查看哪些内容依赖它 |
| `association_suggest` | 读 | 最多 5 篇来自其他项目的相似文档，并附理由；不会创建链接 | 保存重要内容之后 |
| `context_get` | 读 | 某个项目的置顶内容、稳定知识、最近片段、邻居以及你最近的私人记录 | 开始或继续一项任务时 |
| `document_create` | 写 | 创建任意类型的文档 | 保存稳定知识，或不属于本次会话的笔记 |
| `document_update` | 写 | 基于当前 `revision_id` 修改标题、正文或标签（若已变化则返回 `CONFLICT`） | 修正文档 |
| `link_create` | 写 | 在两篇文档之间创建带类型的链接 | 当一篇文档依赖、属于、反驳或取代另一篇时 |
| `link_remove` | 写 | 删除带类型的链接 | 链接不再成立时 |
| `memory_mark_used` | 写 | 记录一次使用（提高该文档对你的激活度） | 文档确实帮上了忙时 |
| `consolidation_propose` | 写 | 根据同一项目的 1–10 个片段，提出一条事实、决策、指南或概念 | 多个片段说明了同一件事时 |
| `session_start` | 写 | 开启会话，并决定片段保存到哪里 | 开始时，在 `project_resolve` 之后 |
| `episode_save` | 写 | 保存片段；同一会话中相同的 `topic` 会更新而不是重复创建 | 出现决策、纠正、偏好、修复、发现或失败尝试的当下 |
| `trail_add` | 写 | 向你的私人记录追加文字 | 由钩子或插件在每次请求时调用 |
| `session_end` | 写 | 关闭会话；总结存入你的私人记录 | 会话结束时 |

只读密钥在 `tools/list` 中看不到写入类工具，调用它们会返回 `FORBIDDEN`。错误以 `isError` 加 `{"error": "NOT_FOUND" | "FORBIDDEN" | "CONFLICT" | "INVALID" | "INTERNAL"}` 的形式返回。你无权读取的内容与不存在的内容返回完全相同的结果（`NOT_FOUND`）。

</details>

<details>
<summary><b>提示词（2 个）与资源</b></summary>

| 提示词 | 作用 |
|---|---|
| `cerrar_sesion` | 关闭会话：先用 `episode_save` 保存遗漏的内容，再调用 `session_end`，写明目标、已完成、已决定、待办 |
| `consolidar` | 知识巩固：检索片段，如果有 1–10 个说明了同一件事，就调用 `consolidation_propose` |

服务器不提供 MCP 资源。

</details>

<a id="examples"></a>
## 示例

以下数据均为虚构。

### 一个已经了解项目的智能体

Ana 在 `acme/checkout` 中打开 Claude Code。她还没输入任何内容，`SessionStart` 钩子就注入了下面这段（原样输出；钩子的标题是西班牙语）：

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

> **Ana：** 给 Stripe 的 webhook 处理程序加上重试。
>
> **智能体：** 上周团队决定在 `processed_events` 表里按 `event.id` 对 Stripe 事件去重，并放弃了按 `order_id` 加锁的方案，因为它在高负载下会死锁。我会在这张表的基础上加重试，不加锁，并保留唯一索引作为保护。
>
> *（……智能体完成实现后，以 topic `stripe-webhook-retries` 调用 `episode_save`）*

对该项目有只读权限的 Bruno，第二天早上在自己的会话里也拿到了同样的上下文。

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

返回结果（`structuredContent`）。在同一会话中用相同的 `topic` 再次调用，会更新同一篇文档并返回 `"created": false`：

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

`match` 表示文档是由哪个列表找到的：`palabras`（关键词）、`significado`（语义）或 `ambos`（两者）。

<a id="configuration"></a>
## 配置

<details>
<summary><b>服务器</b></summary>

| 变量 | 默认值 | 说明 |
|---|---|---|
| `PUBLIC_ORIGIN` | —（必填） | 公网地址，`http(s)://主机[:端口]`，末尾不加斜杠。用于邀请链接、智能体接入套件，以及校验 `/mcp` 的 `Origin` |
| `DATABASE_URL` | — | 带 pgvector 的 PostgreSQL。它与 `PGLITE_DIR` 必须设置其一 |
| `PGLITE_DIR` | — | PGlite 数据目录（开发用）。其上级目录必须已存在 |
| `PORT` | `3000` | HTTP 端口 |
| `HOST` | `0.0.0.0` | 监听地址 |
| `OLLAMA_URL` | `http://127.0.0.1:11434` | 用于向量嵌入的 Ollama 服务器（Compose 中为 `http://ollama:11434`） |
| `SERVICE_PASSWORD_POSTGRES` | 由 Coolify 生成 | `compose.yaml` 使用的数据库密码；直接用 `docker compose` 时写在 `.env` 中 |

以下内容写死在代码中，不可配置：模型 `bge-m3:567m`（1,024 维）、推荐阈值 0.64、检索下限 0.415 及容差 0.05、待索引内容每 60 秒重试一次、智能体会话闲置 4 小时后关闭、请求体上限 1 MiB。

</details>

<details>
<summary><b>客户端</b></summary>

| 变量 | 使用方 | 说明 |
|---|---|---|
| `ATLAS_URL` | Claude Code 钩子、Hermes 插件 | Atlas 地址 |
| `ATLAS_CLAVE` | Claude Code 钩子、Hermes 插件 | 你的 MCP 密钥 |
| `MCP_ATLAS_API_KEY` | Hermes 插件 | `hermes mcp add atlas` 保存的密钥；缺少 `ATLAS_CLAVE` 时使用 |
| `HERMES_HOME` | Hermes 插件 | 在 Hermes 之外运行时的配置目录（默认 `~/.hermes`） |
| `CEREBRO_URL`、`CEREBRO_CLAVE`、`MCP_CEREBRO_API_KEY` | Claude Code 钩子、Hermes 插件 | 旧名称；缺少 `ATLAS_*` 时仍会读取 |

Hermes 插件先从 Hermes 的密钥作用域读取，再读取配置目录下的 `.env`。

</details>

<details>
<summary><b>Web 前端开发</b></summary>

| 变量 | 默认值 | 说明 |
|---|---|---|
| `VITE_API` | — | 设为 `falsa` 时用示例数据构建 Web 应用（也可在地址后加 `?falsa=1`） |
| `CEREBRO_URL` | `http://127.0.0.1:3412` | `web/vite.real.config.ts` 将 `/api`、`/mcp` 和 `/kit` 代理到的服务器 |

</details>

<a id="privacy-security"></a>
## 隐私与安全

- **别人看不到的内容。** 你的私人大脑只有你自己能读。它不能共享或公开，管理员角色也无法访问任何人的内容：管理员只负责邀请和账号管理。你的私人记录（你对智能体提出的请求和会话总结）同样只属于你。和所有自托管服务一样，运维服务器及其备份的人能够访问数据库。
- **隐藏即不存在。** 你无权读取的文档，与不存在的文档返回完全相同的结果。可见性过滤发生在检索、排序、截取、计数、推荐和绘制图谱之前；只有两端都可读时，链接才会显示。
- **密钥和密码只存哈希。** MCP 密钥由 32 个随机字节生成，只显示一次，数据库中只保存其 SHA-256 哈希；Web 会话和一次性链接也一样。密码使用 scrypt（N = 2¹⁴，r = 8，p = 5）。会话 cookie 设置了 `httpOnly`、`Secure` 和 `SameSite=Lax`。撤销密钥从下一次调用起生效。
- **清理智能体写入的内容。** `<private>` 与 `</private>` 之间的所有内容在保存前都会被删除（未闭合的标签会删除其后的全部内容），钩子也会把它从检索查询中去掉。在智能体写入的任何内容里，疑似机密的部分会被替换为 `[oculto]`：私钥、Atlas 密钥、GitHub、AWS、OpenAI 风格的 `sk-`、Stripe 和 Slack 令牌、URL 中的密码、`Authorization` 请求头、`*PASSWORD=` 变量以及 `password`/`api_key` 赋值。在 Web 应用中只删除 `<private>`，其余内容保持用户输入的原样。
- **私人记录。** 你向智能体提出的每个请求都会记入你的私人记录，这样即使会话中断也不会丢失。它永远不会进入检索、图谱或任何项目；只有你能看到（在私人大脑中的 **Sesiones de tus agentes**），你自己的智能体会在 `context_get` 中拿到你在该项目中的最近 5 条记录。
- **其他措施。** `/mcp` 会拒绝来自其他源的 `Origin` 请求头（防御 DNS rebinding），所有响应都带 `Cache-Control: no-store`，最后一个活跃的管理员账号不能被停用。

<a id="memory-model"></a>
## 记忆模型

Atlas 借鉴了人类记忆研究中几个经过充分验证的思路。它们都不会隐藏或删除任何内容，只会改变内容被想起的先后顺序。

**片段与稳定知识。** 工作中发生的事情保存为 `episodio`（情景记忆）。已经确定的知识则是 `hecho`、`decision`、`guia` 或 `concepto`。`context_get` 会分别返回这两类内容。

**带强化的遗忘（ACT-R）。** 每个人对每篇文档都有自己的激活度，采用 ACT-R 的基础水平学习方程（Anderson 与 Schooler，1991）：

$$B_i = \ln\Big(\sum_j t_j^{-d}\Big), \qquad d = 0.5$$

其中 *t<sub>j</sub>* 是距离每次使用的秒数（至少 1 秒），*d* = 0.5 是 ACT-R 文献中的标准衰减参数。打开文档（Web 或 `document_get`）和 `memory_mark_used` 计为使用；创建、编辑或出现在结果列表中不算。一个人的使用行为不会改变其他人看到的顺序。置顶文档始终排在最前面。

**知识巩固。** 智能体根据同一项目的 1 到 10 个片段提出总结（`consolidation_propose`）。提案会进入 **Propuestas** 收件箱，等待能写入该项目、且能读取全部来源的人处理。确认提案的人（必要时可先修改）成为文档作者；新文档继承项目权限，并通过 `se_basa_en` 链接到每个来源片段。智能体的猜测不会在没人看过的情况下变成事实。

**邻居激活。** 在 `context_get` 中，排在最前面的三篇文档（依次为置顶、稳定知识、片段）作为种子。与种子相隔一条链接的每篇可见文档得分 1/(60 + 种子排名)；最多返回 3 个邻居，每个都附带理由（`enlazado con "<标题>" (<链接类型>)`）。

**语义检索，参数经过实测。** 检索用 Reciprocal Rank Fusion（Cormack、Clarke 与 Büttcher，2009；k = 60）融合三个排序列表：关键词（PostgreSQL 全文检索，最多 200 条）、语义（bge-m3，最接近的 20 条）以及读者自己的激活度。这些参数是测出来的，不是拍脑袋定的（[阈值](docs/plan/medidas/umbral.md)、[检索](docs/plan/medidas/busqueda.md)）：

| 数值 | 用途 | 测量方式 |
|---|---|---|
| 相似度阈值 **0.64** | 跨项目推荐（“换种说法讲的是同一件事”） | 60 对西班牙语合成样本：在 0.6405 处 F1 最高，为 0.879（精确率 0.806，召回率 0.967） |
| 下限 **0.415** + 容差 **0.05** | 余弦相似度 ≥ 0.415 且与最佳结果相差不超过 0.05 的文档才进入语义列表 | 15 篇文档、55 个查询（37 个有答案，18 个无关）：无关查询的最高值为 0.4108；没有共同词语的答案最低从 0.4223 开始；没有任何答案比最佳结果低 0.0366 以上 |

<a id="development"></a>
## 开发

需要 Node 26（与 Docker 镜像一致）、运行 Hermes 插件测试所需的 Python 3；如需语义检索，可选装带 `bge-m3:567m` 的 Ollama。

```bash
npm ci
bash scripts/check.sh        # 类型检查、单元测试、Hermes 插件测试和 Web 构建
bash scripts/aceptacion.sh   # 20 个验收场景
```

测试使用 PGlite 和一个确定性的模拟嵌入器；唯一调用真实 Ollama 的测试会在 Ollama 未运行时自动跳过。

**用 PGlite 在本地运行**（无需 Docker，也无需 PostgreSQL）：

```bash
npx tsc -p tsconfig.json && npx vite build
mkdir -p .datos
export PUBLIC_ORIGIN=http://localhost:3000 PGLITE_DIR=.datos/pglite
node dist/src/consola.js crear-admin --email you@example.com --nombre "Your Name"
node dist/src/servidor.js    # 输出 “Atlas escucha en …”
```

使用 PGlite 时，请在服务器停止的状态下执行控制台命令：PGlite 不允许两个进程同时使用同一个目录。

```text
.
├── src/
│   ├── servidor.ts     # 入口：读取环境变量、开始监听、每分钟重新索引
│   ├── consola.ts      # crear-admin、enlace-contrasena
│   ├── app.ts          # 迁移 + Fastify 路由
│   ├── acceso/         # 统一访问模块：谁能读写什么
│   ├── bd/             # PGlite 或 pg 连接、迁移
│   ├── cuentas/        # 密码、一次性链接、会话、MCP 密钥
│   ├── dominio/        # 文档、链接、检索、图谱、上下文、会话、接入套件
│   ├── http/           # Web API 路由
│   └── mcp/            # MCP 服务器、工具、说明和提示词
├── web/                # Preact + Vite Web 应用
├── kit/                # Claude Code 钩子和 Hermes 插件，通过 /kit/ 提供下载
├── tests/              # 单元、验收、集成测试和 Hermes 插件测试
├── scripts/            # check.sh、aceptacion.sh、medir-umbral.ts
├── compose.yaml
└── Dockerfile
```

<a id="limits-roadmap"></a>
## 已知限制与路线图

- **西班牙语优先。** Web 界面目前只有西班牙语。智能体收到的文字（说明、工具描述、提示词、钩子输出）以及文档类型和链接类型的标识符也是西班牙语。关键词检索使用 PostgreSQL 的西班牙语文本配置；语义检索（bge-m3）支持多语言。
- **非常短的语句。** 当文档非常短（只有标题和一句话）时，与答案没有任何共同词语的查询可能被语义检索漏掉：在 27 个有答案的实测查询中漏掉了 2 个（“sueldo”，0.3871；“recuperar lo que se borró”，0.3572）。只要有词语相同，关键词检索仍能找到文档。实测的余量很小，语料也是合成的。
- **Hermes 在会话关闭时无法提醒智能体。** `on_session_finalize` 不会变成模型的一个回合，因此插件无法要求智能体补存遗漏的内容。当场保存和上下文压缩后的提醒可以弥补这一点。
- **Coolify 部署尚未测试。** Docker 镜像和 Compose 文件已在本地完成端到端运行（pgvector、带 `bge-m3:567m` 的 Ollama、MCP 和检索）；首次真实的 Coolify 部署仍待进行。
- **规模。** 每次查询都会重新计算可见性，语义检索为精确检索（没有 HNSW 索引），以确保先过滤、后排序。预计可以支撑数万篇文档；更大规模尚未测量。

v1 不包含：向其他团队同步或导出、导入旧的记忆、附件和 PDF、内置聊天、自动发布。

<a id="acknowledgements"></a>
## 致谢

- **[rsc-brain](https://github.com/ericrisco/rsc-brain)**（MIT，Eric Risco）：带类型文档以及“先提案、再由人确认”的知识巩固方式受其启发。Atlas 的图谱代码为独立实现。
- **[Engram](https://github.com/Gentleman-Programming/engram)**：当场保存以及围绕上下文压缩进行保存的钩子设计受其启发。
- J. R. Anderson 与 L. J. Schooler，“Reflections of the environment in memory”，*Psychological Science* 2(6)，1991，激活模型的理论基础。
- G. V. Cormack、C. L. A. Clarke 与 S. Büttcher，“Reciprocal Rank Fusion outperforms Condorcet and individual rank learning methods”，SIGIR 2009。
- **IBM Plex** 和 **Fraunces** 字体，采用 SIL Open Font License 1.1 授权（许可证文本见 [`web/public/fonts/`](web/public/fonts/)）。

<a id="license"></a>
## 许可证

[MIT](LICENSE) © 2026 sicora。可用于任何用途。
