// F1 · Conexión y migración: lo mismo por PGlite directo y por el driver `pg` (Pool sobre PGlite).
import { createPgConfig } from '@electric-sql/pglite/node-postgres'
import pg from 'pg'
import { afterEach, describe, expect, it } from 'vitest'
import { crearPglite, desdePglite, desdePool } from '../../src/bd/conexion.js'
import { aplicarMigraciones, MIGRACIONES } from '../../src/bd/migraciones.js'
import type { Database } from '../../src/dominio/tipos.js'

const AHORA = new Date('2026-12-01T09:00:00.000Z')
const TABLAS = [
  'agent_sessions', 'document_grants', 'document_links', 'document_uses', 'documents', 'mcp_keys', 'one_time_links',
  'project_grants', 'project_repositories', 'projects', 'proposals', 'schema_migrations', 'session_episodes',
  'session_trail', 'users', 'web_sessions',
]

const abiertas: Database[] = []
afterEach(async () => {
  for (const db of abiertas.splice(0)) await db.close()
})

async function porPglite(): Promise<Database> {
  const db = desdePglite(await crearPglite())
  abiertas.push(db)
  return db
}
async function porPg(): Promise<Database> {
  const db = desdePool(new pg.Pool(createPgConfig(await crearPglite())))
  abiertas.push(db)
  return db
}

async function tablas(db: Database): Promise<string[]> {
  const filas = await db.query<{ t: string }>(
    "SELECT table_name AS t FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY 1",
  )
  return filas.map((f) => f.t)
}

async function sembrar(db: Database): Promise<void> {
  await db.query("INSERT INTO users (id, email, display_name, password_hash, role, created_at) VALUES ('u1', 'a@b.es', 'A', 'x', 'admin', $1)", [AHORA])
  await db.query("INSERT INTO projects (id, name, kind, owner_id, created_at) VALUES ('p1', 'Personal', 'personal', 'u1', $1)", [AHORA])
}

describe.each([
  ['PGlite', porPglite],
  ['pg', porPg],
])('base de datos por %s', (_nombre, abrir) => {
  it('aplica 001_v1 y 002_fin_de_sesion una vez, crea todas las tablas y la segunda vez no hace nada', async () => {
    const db = await abrir()
    expect(await aplicarMigraciones(db, AHORA)).toEqual(['001_v1', '002_fin_de_sesion'])
    expect(await tablas(db)).toEqual(TABLAS)
    expect(await aplicarMigraciones(db, AHORA)).toEqual([])
  })

  it('B5 (revisión B4, m3): la 002 sobre datos de la 001: las cerradas quedan en cliente y la última actividad sale del rastro', async () => {
    const db = await abrir()
    expect(await aplicarMigraciones(db, AHORA, MIGRACIONES.slice(0, 1))).toEqual(['001_v1'])
    await sembrar(db)
    await db.query("INSERT INTO mcp_keys (id, user_id, name, key_hash, permission, project_ids, created_at) VALUES ('k1', 'u1', 'clave', 'h1', 'write', ARRAY['p1'], $1)", [AHORA])
    const hora = (min: number) => new Date(AHORA.getTime() + min * 60_000)
    const sesion = "INSERT INTO agent_sessions (id, user_id, key_id, client, started_at, ended_at) VALUES ($1, 'u1', 'k1', 'hermes', $2, $3)"
    await db.query(sesion, ['cerrada', hora(0), hora(30)])
    await db.query(sesion, ['con-rastro', hora(10), null])
    await db.query(sesion, ['sin-rastro', hora(20), null])
    await db.query("INSERT INTO session_trail (session_id, user_id, text, created_at) VALUES ('con-rastro', 'u1', 'a', $1), ('con-rastro', 'u1', 'b', $2)", [hora(40), hora(50)])
    expect(await aplicarMigraciones(db, AHORA)).toEqual(['002_fin_de_sesion'])
    const filas = await db.query<{ id: string; end_reason: string | null; last_activity_at: Date }>('SELECT id, end_reason, last_activity_at FROM agent_sessions ORDER BY id')
    expect(filas.map((f) => [f.id, f.end_reason, new Date(f.last_activity_at).toISOString()])).toEqual([
      ['cerrada', 'cliente', hora(0).toISOString()],
      ['con-rastro', null, hora(50).toISOString()],
      ['sin-rastro', null, hora(20).toISOString()],
    ])
  })

  it('busca en español sin acentos por título, etiquetas y texto', async () => {
    const db = await abrir()
    await aplicarMigraciones(db, AHORA)
    await sembrar(db)
    await db.query(
      "INSERT INTO documents (id, project_id, type, title, body, tags, author_id, revision_id, created_at, updated_at) VALUES ('d1', 'p1', 'guia', 'Nóminas y pingüinos', 'Cómo tramitar un despido', ARRAY['Contratación'], 'u1', 'r1', $1, $1)",
      [AHORA],
    )
    const buscar = async (q: string) =>
      (await db.query<{ id: string }>("SELECT id FROM documents WHERE search_vector @@ plainto_tsquery('spanish', cb_sin_acentos($1))", [q])).map((f) => f.id)
    expect(await buscar('nominas')).toEqual(['d1'])
    // La diéresis solo la quita unaccent (el lematizador español ya quita las tildes).
    expect(await buscar('pinguinos')).toEqual(['d1'])
    expect(await buscar('despidos')).toEqual(['d1'])
    expect(await buscar('contratacion')).toEqual(['d1'])
    expect(await buscar('vacaciones')).toEqual([])
  })

  it('la columna de búsqueda se calcula sin search_path, como al restaurar una copia con pg_restore', async () => {
    const db = await abrir()
    await aplicarMigraciones(db, AHORA)
    await sembrar(db)
    // pg_dump y pg_restore trabajan con search_path vacío: toda función que use una columna generada o un índice
    // tiene que nombrar las demás con su esquema (revisión F1-F14, I1).
    const filas = await db.transaction(async (tx) => {
      await tx.query("SELECT set_config('search_path', '', true)")
      await tx.query(
        "INSERT INTO public.documents (id, project_id, type, title, body, tags, author_id, revision_id, created_at, updated_at) VALUES ('d2', 'p1', 'guia', 'Despliegue', 'Cómo desplegar', ARRAY['Ops'], 'u1', 'r1', $1, $1)",
        [AHORA],
      )
      return tx.query<{ v: string }>("SELECT search_vector::text AS v FROM public.documents WHERE id = 'd2'")
    })
    expect(filas).toEqual([{ v: "'despleg':4B 'desplieg':1A 'ops':2A" }])
  })

  it('una transacción que falla no deja nada', async () => {
    const db = await abrir()
    await aplicarMigraciones(db, AHORA)
    await expect(
      db.transaction(async (tx) => {
        await tx.query("INSERT INTO users (id, email, display_name, password_hash, role, created_at) VALUES ('u9', 'z@b.es', 'Z', 'x', 'member', $1)", [AHORA])
        throw new Error('fallo a propósito')
      }),
    ).rejects.toThrow('fallo a propósito')
    expect(await db.query("SELECT id FROM users WHERE id = 'u9'")).toEqual([])
  })

  it('una migración rota no se aplica a medias', async () => {
    const db = await abrir()
    const rota = [{ nombre: '900_rota', sql: 'CREATE TABLE t_medias (a int); SELECT 1/0;' }]
    await expect(aplicarMigraciones(db, AHORA, rota)).rejects.toThrow()
    expect(await db.query("SELECT 1 FROM information_schema.tables WHERE table_name = 't_medias'")).toEqual([])
    expect(await db.query("SELECT name FROM schema_migrations WHERE name = '900_rota'")).toEqual([])
  })

  it('solo hay un cerebro personal por cuenta', async () => {
    const db = await abrir()
    await aplicarMigraciones(db, AHORA)
    await sembrar(db)
    // Dentro de una transacción: pg-pool descarta el cliente cuando pool.query falla, y el adaptador de PGlite
    // para pg no sabe reconectar. Con PostgreSQL real daría igual; así la prueba vale para los dos.
    const otro = "INSERT INTO projects (id, name, kind, owner_id, created_at) VALUES ('p2', 'Otro', 'personal', 'u1', $1)"
    await expect(db.transaction((tx) => tx.query(otro, [AHORA]))).rejects.toThrow()
    await db.query("INSERT INTO projects (id, name, kind, owner_id, created_at) VALUES ('p3', 'Atlas', 'project', 'u1', $1)", [AHORA])
  })
})
