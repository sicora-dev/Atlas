// F15h · La activación llega como número también por el driver `pg` (revisión F1-F14, m4). Con `numeric`, `pg` la
// entregaba como texto y el orden solo salía bien porque JavaScript convierte al restar.
import { createPgConfig } from '@electric-sql/pglite/node-postgres'
import pg from 'pg'
import { describe, expect, it } from 'vitest'
import { crearPglite, desdePool } from '../../src/bd/conexion.js'
import { aplicarMigraciones } from '../../src/bd/migraciones.js'
import { ACTIVACION_SQL } from '../../src/dominio/documentos.js'

const T0 = new Date('2026-12-01T09:00:00.000Z')
const antes = (s: number) => new Date(T0.getTime() - s * 1000)

describe('activación', () => {
  it('por el driver pg es un número, no un texto, y vale ln(Σ t^-0,5)', async () => {
    const db = desdePool(new pg.Pool(createPgConfig(await crearPglite())))
    try {
      await aplicarMigraciones(db, T0)
      await db.query("INSERT INTO users (id, email, display_name, password_hash, role, created_at) VALUES ('u1', 'u1@e.es', 'U', 'x', 'member', $1)", [T0])
      await db.query("INSERT INTO projects (id, name, kind, owner_id, created_at) VALUES ('p1', 'Atlas', 'project', 'u1', $1)", [T0])
      await db.query(
        "INSERT INTO documents (id, project_id, type, title, body, tags, author_id, revision_id, created_at, updated_at) VALUES ('d1', 'p1', 'nota', 'Nota', 'Texto.', '{}', 'u1', 'r1', $1, $1)",
        [T0],
      )
      await db.query("INSERT INTO document_uses (user_id, document_id, used_at) VALUES ('u1', 'd1', $1), ('u1', 'd1', $2)", [antes(100), antes(400)])
      const filas = await db.query<{ b: unknown }>(`SELECT ${ACTIVACION_SQL} AS b FROM documents d WHERE d.id = 'd1' AND $2::text[] IS NULL`, ['u1', null, T0])
      expect(typeof filas[0]?.b).toBe('number')
      expect(filas[0]?.b).toBeCloseTo(Math.log(100 ** -0.5 + 400 ** -0.5), 12)
    } finally {
      await db.close()
    }
  })
})
