// F8 · Enlaces: escribir en el origen y leer el destino, sin tocar ninguno de los dos extremos.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Actor } from '../../src/acceso/acceso.js'
import { crearPglite, desdePglite } from '../../src/bd/conexion.js'
import { aplicarMigraciones } from '../../src/bd/migraciones.js'
import { crearDocumento, leerDocumento } from '../../src/dominio/documentos.js'
import { crearEnlace, quitarEnlace } from '../../src/dominio/enlaces.js'
import type { Database } from '../../src/dominio/tipos.js'

const T0 = new Date('2026-12-01T09:00:00.000Z')
const T1 = new Date('2026-12-02T09:00:00.000Z')
const web = (user_id: string): Actor => ({ user_id, role: 'member', scope: null, key_permission: null, key_id: null })
const [alba, bea] = [web('alba'), web('bea')]
let db: Database
let guia: string
let concepto: string
let privada: string

async function codigo(p: Promise<unknown>): Promise<string> {
  try {
    await p
    return 'SIN ERROR'
  } catch (e) {
    return (e as { code?: string }).code ?? (e as Error).message
  }
}

beforeEach(async () => {
  db = desdePglite(await crearPglite())
  await aplicarMigraciones(db, T0)
  for (const u of ['alba', 'bea']) {
    await db.query("INSERT INTO users (id, email, display_name, password_hash, role, created_at) VALUES ($1, $1 || '@e.es', $1, 'x', 'member', $2)", [u, T0])
  }
  await db.query("INSERT INTO projects (id, name, kind, owner_id, created_at) VALUES ('atlas', 'Atlas', 'project', 'alba', $1), ('boreal', 'Boreal', 'project', 'alba', $1), ('personal-alba', 'Personal', 'personal', 'alba', $1)", [T0])
  await db.query("INSERT INTO project_grants VALUES ('atlas', 'bea', 'write', $1), ('boreal', 'bea', 'read', $1)", [T0])
  const doc = async (p: string, t: string) => (await crearDocumento(db, alba, T0, { project_id: p, type: 'guia', title: t, body: '' })).document_id
  guia = await doc('atlas', 'Guía')
  concepto = await doc('boreal', 'Concepto')
  privada = await doc('personal-alba', 'Privada')
})
afterEach(async () => {
  await db.close()
})

describe('enlaces', () => {
  it('crea un enlace entre proyectos sin cambiar la revisión ni la fecha de los extremos, y es idempotente', async () => {
    const antes = await leerDocumento(db, alba, T0, concepto, false)
    const r = await crearEnlace(db, bea, T1, guia, concepto, 'depende_de')
    expect(r.created).toBe(true)
    expect(r.documento.links.map((l) => [l.type, l.direction, l.other.title, l.other.project_name])).toEqual([['depende_de', 'out', 'Concepto', 'Boreal']])
    expect((await crearEnlace(db, bea, T1, guia, concepto, 'depende_de')).created).toBe(false)
    const despues = await leerDocumento(db, alba, T0, concepto, false)
    expect([despues.revision_id, despues.updated_at]).toEqual([antes.revision_id, antes.updated_at])
    expect((await leerDocumento(db, alba, T0, guia, false)).updated_at).toBe(T0.toISOString())
  })

  it('pide escribir en el origen y leer el destino; oculto = inexistente; se_basa_en y a sí mismo no', async () => {
    expect(await codigo(crearEnlace(db, bea, T1, concepto, guia, 'relaciona'))).toBe('FORBIDDEN')
    expect(await codigo(crearEnlace(db, bea, T1, guia, privada, 'relaciona'))).toBe('NOT_FOUND')
    expect(await codigo(crearEnlace(db, bea, T1, guia, 'no-existe', 'relaciona'))).toBe('NOT_FOUND')
    expect(await codigo(crearEnlace(db, alba, T1, guia, concepto, 'se_basa_en'))).toBe('INVALID')
    expect(await codigo(crearEnlace(db, alba, T1, guia, guia, 'relaciona'))).toBe('INVALID')
    expect(await codigo(crearEnlace(db, { ...alba, key_permission: 'read' }, T1, guia, concepto, 'relaciona'))).toBe('FORBIDDEN')
  })

  it('quitar un enlace lo borra; si no está, NOT_FOUND', async () => {
    await crearEnlace(db, alba, T1, guia, concepto, 'parte_de')
    expect((await quitarEnlace(db, bea, T1, guia, concepto, 'parte_de')).links).toEqual([])
    expect(await codigo(quitarEnlace(db, bea, T1, guia, concepto, 'parte_de'))).toBe('NOT_FOUND')
  })
})
