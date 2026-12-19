// Conexión a PostgreSQL detrás de la interfaz `Database` (tipos.ts): PGlite en pruebas y desarrollo,
// `pg` en producción. Las dos dan las mismas filas para el mismo SQL (D10).
import { PGlite, type Transaction } from '@electric-sql/pglite'
import { vector } from '@electric-sql/pglite-pgvector'
import { unaccent } from '@electric-sql/pglite/contrib/unaccent'
import { mkdirSync } from 'node:fs'
import pg from 'pg'
import type { Database, DatabaseOptions } from '../dominio/tipos.js'

/** PGlite con las extensiones que usa la migración (vector y unaccent). Sin carpeta = en memoria. */
export async function crearPglite(dataDir?: string): Promise<PGlite> {
  // La carpeta se crea si falta (antes daba ENOENT con PGLITE_DIR=.datos/pglite sin crear .datos).
  if (dataDir && !dataDir.includes('://')) mkdirSync(dataDir, { recursive: true })
  return PGlite.create({ dataDir, extensions: { vector, unaccent } })
}

function consultasDe(tx: Transaction): Pick<Database, 'query'> {
  return {
    async query<Row = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<Row[]> {
      return (await tx.query<Row>(sql, params)).rows
    },
  }
}

export function desdePglite(pglite: PGlite): Database {
  return {
    async query<Row = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<Row[]> {
      return (await pglite.query<Row>(sql, params)).rows
    },
    async exec(sql: string): Promise<void> {
      await pglite.exec(sql)
    },
    async transaction<T>(fn: (tx: Pick<Database, 'query'>) => Promise<T>): Promise<T> {
      return pglite.transaction((tx) => fn(consultasDe(tx)))
    },
    async close(): Promise<void> {
      await pglite.close()
    },
  }
}

export function desdePool(pool: pg.Pool): Database {
  return {
    async query<Row = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<Row[]> {
      return (await pool.query(sql, params)).rows as Row[]
    },
    async exec(sql: string): Promise<void> {
      await pool.query(sql)
    },
    async transaction<T>(fn: (tx: Pick<Database, 'query'>) => Promise<T>): Promise<T> {
      const cliente = await pool.connect()
      try {
        await cliente.query('BEGIN')
        const valor = await fn({
          async query<Row = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<Row[]> {
            return (await cliente.query(sql, params)).rows as Row[]
          },
        })
        await cliente.query('COMMIT')
        return valor
      } catch (error) {
        await cliente.query('ROLLBACK').catch(() => undefined)
        throw error
      } finally {
        cliente.release()
      }
    },
    async close(): Promise<void> {
      await pool.end()
    },
  }
}

export async function abrirBaseDatos(opciones: DatabaseOptions): Promise<Database> {
  if (opciones.kind === 'pglite') return desdePglite(await crearPglite(opciones.dataDir))
  return desdePool(new pg.Pool({ connectionString: opciones.url, max: 10 }))
}
