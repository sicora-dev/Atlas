// Migraciones de Atlas: el SQL va aquí (no en archivos sueltos) para que valga igual en `src`, en
// `dist` y en PGlite. Cada migración se manda en un solo `exec`: PostgreSQL ejecuta varias sentencias de
// una consulta simple como una sola transacción, así que una migración rota no deja nada a medias.
// Regla: nada de now() en SQL; las horas llegan como parámetro desde el reloj inyectable.
import type { Database } from '../dominio/tipos.js'

export interface Migracion {
  nombre: string
  sql: string
}

const SQL_001_V1 = `
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS unaccent;

-- Texto sin acentos, inmutable para poder usarlo en una columna generada (unaccent es STABLE).
CREATE FUNCTION cb_sin_acentos(t text) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
  AS $$ SELECT public.unaccent('public.unaccent'::regdictionary, t) $$;

-- Vector de búsqueda en español: título y etiquetas pesan A, el texto pesa B.
-- Las funciones que usa una columna generada o un índice nombran a las demás con su esquema (public.):
-- pg_dump y pg_restore trabajan con search_path vacío y sin esquema la copia no se puede restaurar.
CREATE FUNCTION cb_vector_texto(titulo text, cuerpo text, etiquetas text[]) RETURNS tsvector
  LANGUAGE sql IMMUTABLE PARALLEL SAFE
  AS $$ SELECT setweight(to_tsvector('spanish'::regconfig, coalesce(public.cb_sin_acentos(titulo), '')), 'A')
            || setweight(to_tsvector('spanish'::regconfig, coalesce(public.cb_sin_acentos(array_to_string(etiquetas, ' ')), '')), 'A')
            || setweight(to_tsvector('spanish'::regconfig, coalesce(public.cb_sin_acentos(cuerpo), '')), 'B') $$;

CREATE TABLE users (
  id text PRIMARY KEY,
  email text NOT NULL UNIQUE,
  display_name text NOT NULL CHECK (length(display_name) BETWEEN 1 AND 80),
  password_hash text NOT NULL,
  role text NOT NULL CHECK (role IN ('admin', 'member')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
  created_at timestamptz NOT NULL
);

CREATE TABLE one_time_links (
  id text PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('invitacion', 'cambio_contrasena')),
  token_hash text NOT NULL UNIQUE,
  email text NOT NULL,
  user_id text REFERENCES users(id) ON DELETE CASCADE,
  created_by text REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  cancelled_at timestamptz,
  CHECK ((kind = 'invitacion') = (user_id IS NULL))
);

CREATE TABLE web_sessions (
  token_hash text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL
);
CREATE INDEX web_sessions_user ON web_sessions (user_id);

CREATE TABLE projects (
  id text PRIMARY KEY,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  kind text NOT NULL CHECK (kind IN ('personal', 'project')),
  owner_id text NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL
);
CREATE UNIQUE INDEX projects_one_personal ON projects (owner_id) WHERE kind = 'personal';

CREATE TABLE project_grants (
  project_id text NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  permission text NOT NULL CHECK (permission IN ('read', 'write')),
  created_at timestamptz NOT NULL,
  PRIMARY KEY (project_id, user_id)
);
CREATE INDEX project_grants_user ON project_grants (user_id);

CREATE TABLE project_repositories (
  project_id text NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  url text NOT NULL,
  created_at timestamptz NOT NULL,
  PRIMARY KEY (project_id, url)
);
CREATE INDEX project_repositories_url ON project_repositories (url);

CREATE TABLE documents (
  id text PRIMARY KEY,
  project_id text NOT NULL REFERENCES projects(id),
  type text NOT NULL CHECK (type IN ('episodio', 'nota', 'hecho', 'decision', 'guia', 'concepto')),
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  body text NOT NULL CHECK (length(body) <= 100000),
  tags text[] NOT NULL DEFAULT '{}',
  author_id text NOT NULL REFERENCES users(id),
  revision_id text NOT NULL,
  inherits_project boolean NOT NULL DEFAULT true,
  is_public boolean NOT NULL DEFAULT false,
  pinned boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  search_vector tsvector GENERATED ALWAYS AS (cb_vector_texto(title, body, tags)) STORED,
  embedding vector(1024),
  embedding_revision_id text
);
CREATE INDEX documents_project ON documents (project_id);
CREATE INDEX documents_search ON documents USING gin (search_vector);

CREATE TABLE document_grants (
  document_id text NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  permission text NOT NULL CHECK (permission IN ('read', 'write')),
  created_at timestamptz NOT NULL,
  PRIMARY KEY (document_id, user_id)
);
CREATE INDEX document_grants_user ON document_grants (user_id);

CREATE TABLE document_links (
  from_document_id text NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  to_document_id text NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('relaciona', 'depende_de', 'parte_de', 'contradice', 'sustituye', 'se_basa_en')),
  created_by text NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL,
  PRIMARY KEY (from_document_id, to_document_id, type),
  CHECK (from_document_id <> to_document_id)
);
CREATE INDEX document_links_to ON document_links (to_document_id);

CREATE TABLE document_uses (
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  document_id text NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  used_at timestamptz NOT NULL
);
CREATE INDEX document_uses_user_doc ON document_uses (user_id, document_id);

CREATE TABLE mcp_keys (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  key_hash text NOT NULL UNIQUE,
  permission text NOT NULL CHECK (permission IN ('read', 'write')),
  project_ids text[] NOT NULL,
  created_at timestamptz NOT NULL,
  last_used_at timestamptz,
  revoked_at timestamptz
);

CREATE TABLE proposals (
  id text PRIMARY KEY,
  project_id text NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  proposed_by text NOT NULL REFERENCES users(id),
  type text NOT NULL CHECK (type IN ('hecho', 'decision', 'guia', 'concepto')),
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  body text NOT NULL CHECK (length(body) <= 100000),
  tags text[] NOT NULL DEFAULT '{}',
  source_document_ids text[] NOT NULL CHECK (cardinality(source_document_ids) BETWEEN 1 AND 10),
  status text NOT NULL DEFAULT 'pendiente' CHECK (status IN ('pendiente', 'confirmada', 'descartada')),
  created_at timestamptz NOT NULL,
  decided_by text REFERENCES users(id),
  decided_at timestamptz,
  document_id text REFERENCES documents(id) ON DELETE SET NULL
);

CREATE TABLE agent_sessions (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key_id text NOT NULL REFERENCES mcp_keys(id) ON DELETE CASCADE,
  client text NOT NULL CHECK (length(client) BETWEEN 1 AND 40),
  repo_url text,
  project_id text REFERENCES projects(id) ON DELETE SET NULL,
  save_project_id text REFERENCES projects(id) ON DELETE SET NULL,
  started_at timestamptz NOT NULL,
  ended_at timestamptz
);

CREATE TABLE session_episodes (
  session_id text NOT NULL REFERENCES agent_sessions(id) ON DELETE CASCADE,
  topic text NOT NULL CHECK (length(topic) BETWEEN 1 AND 80),
  document_id text NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  PRIMARY KEY (session_id, topic)
);

CREATE TABLE session_trail (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  session_id text NOT NULL REFERENCES agent_sessions(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  text text NOT NULL CHECK (length(text) <= 4000),
  created_at timestamptz NOT NULL
);
CREATE INDEX session_trail_user ON session_trail (user_id, created_at);

-- Única definición de «qué documentos puede leer y escribir una cuenta» (D6). p_scope = proyectos de la
-- clave MCP, o NULL en la web. En un proyecto personal solo cuenta el titular, aunque haya filas raras.
CREATE FUNCTION cb_visible_documents(p_user text, p_scope text[])
  RETURNS TABLE (document_id text, project_id text, can_write boolean)
  LANGUAGE sql STABLE
  AS $$
  SELECT d.id, d.project_id, bool_or(v.escribe)
  FROM users u
  JOIN documents d ON true
  JOIN projects p ON p.id = d.project_id
  JOIN LATERAL (
    SELECT true AS escribe WHERE p.owner_id = u.id
    UNION ALL
    SELECT g.permission = 'write' FROM project_grants g
      WHERE p.kind = 'project' AND d.inherits_project AND g.project_id = p.id AND g.user_id = u.id
    UNION ALL
    SELECT g.permission = 'write' FROM document_grants g
      WHERE p.kind = 'project' AND g.document_id = d.id AND g.user_id = u.id
    UNION ALL
    SELECT false WHERE p.kind = 'project' AND d.is_public
  ) v ON true
  WHERE u.id = p_user AND u.status = 'active'
    AND (p_scope IS NULL OR d.project_id = ANY (p_scope))
  GROUP BY d.id, d.project_id
  $$;
`

// B4: cierre de las sesiones de agente sin actividad (prueba real, F3: «hermes chat -q» nunca manda session_end).
// end_reason: 'cliente' (session_end del gancho o del plugin) o 'inactividad' (el servidor, tras 4 horas sin actividad).
// last_activity_at: última llamada del cliente con esa sesión; las de antes toman su última petición del rastro.
const SQL_002_FIN_DE_SESION = `
ALTER TABLE agent_sessions ADD COLUMN end_reason text CHECK (end_reason IN ('cliente', 'inactividad'));
ALTER TABLE agent_sessions ADD COLUMN last_activity_at timestamptz;
UPDATE agent_sessions s SET last_activity_at = greatest(s.started_at, (SELECT max(t.created_at) FROM session_trail t WHERE t.session_id = s.id));
UPDATE agent_sessions SET end_reason = 'cliente' WHERE ended_at IS NOT NULL;
CREATE INDEX agent_sessions_abiertas ON agent_sessions (last_activity_at) WHERE ended_at IS NULL;
`

export const MIGRACIONES: Migracion[] = [
  { nombre: '001_v1', sql: SQL_001_V1 },
  { nombre: '002_fin_de_sesion', sql: SQL_002_FIN_DE_SESION },
]

/** Aplica en orden las migraciones que falten. Devuelve los nombres aplicados en esta llamada. */
export async function aplicarMigraciones(db: Database, ahora: Date, migraciones: Migracion[] = MIGRACIONES): Promise<string[]> {
  await db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL);')
  const hechas = new Set((await db.query<{ name: string }>('SELECT name FROM schema_migrations')).map((f) => f.name))
  const aplicadas: string[] = []
  for (const m of migraciones) {
    if (hechas.has(m.nombre)) continue
    if (!/^[0-9a-z_]+$/.test(m.nombre)) throw new Error(`nombre de migración no válido: ${m.nombre}`)
    await db.exec(`${m.sql}\nINSERT INTO schema_migrations (name, applied_at) VALUES ('${m.nombre}', '${ahora.toISOString()}');`)
    aplicadas.push(m.nombre)
  }
  return aplicadas
}
