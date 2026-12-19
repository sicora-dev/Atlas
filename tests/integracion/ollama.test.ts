// F10 · Integración con Ollama y bge-m3 (D9). Es la única prueba que usa la red local; se salta si Ollama
// no responde en 127.0.0.1:11434 o no tiene el modelo fijado, así `scripts/check.sh` no depende de él.
// B3b: usa el modelo local con la huella de bge-m3:567m (HUELLA_BGE_M3), se llame `bge-m3:567m` o `bge-m3:latest`.
import { describe, expect, it } from 'vitest'
import type { Actor } from '../../src/acceso/acceso.js'
import { crearPglite, desdePglite } from '../../src/bd/conexion.js'
import { aplicarMigraciones } from '../../src/bd/migraciones.js'
import { crearDocumento } from '../../src/dominio/documentos.js'
import { crearEmbedderOllama, HUELLA_BGE_M3, indexarPendientes, listaSignificado, UMBRAL_BGE_M3 } from '../../src/dominio/significado.js'

const URL_OLLAMA = 'http://127.0.0.1:11434'

async function modeloLocal(): Promise<string> {
  try {
    const r = await fetch(`${URL_OLLAMA}/api/tags`, { signal: AbortSignal.timeout(2000) })
    const datos = (await r.json()) as { models?: { name: string; digest: string }[] }
    return (r.ok && (datos.models ?? []).find((m) => m.digest === HUELLA_BGE_M3)?.name) || ''
  } catch {
    return ''
  }
}
const modelo = await modeloLocal()
const disponible = modelo !== ''

function coseno(a: number[], b: number[]): number {
  let ab = 0
  let aa = 0
  let bb = 0
  for (let i = 0; i < a.length; i++) {
    ab += (a[i] ?? 0) * (b[i] ?? 0)
    aa += (a[i] ?? 0) ** 2
    bb += (b[i] ?? 0) ** 2
  }
  return ab / Math.sqrt(aa * bb)
}

describe('Ollama con bge-m3', () => {
  it.skipIf(!disponible)('«baja de un empleado» se parece más a «despido» que a «receta de paella»', async () => {
    const e = crearEmbedderOllama(URL_OLLAMA, 0.5, fetch, modelo)
    const [q, despido, paella] = await e.embed(['baja de un empleado', 'Cómo tramitar un despido', 'Receta de paella'])
    expect(q).toHaveLength(1024)
    expect(coseno(q ?? [], despido ?? [])).toBeGreaterThan(coseno(q ?? [], paella ?? []))
  }, 60000)

  it.skipIf(!disponible)('B3: «qué hago antes de publicar» tiene por significado más cerca el documento que lo explica', async () => {
    const T0 = new Date('2026-12-01T09:00:00.000Z')
    const alba: Actor = { user_id: 'alba', role: 'member', scope: null, key_permission: null, key_id: null }
    const db = desdePglite(await crearPglite())
    try {
      await aplicarMigraciones(db, T0)
      await db.query("INSERT INTO users (id, email, display_name, password_hash, role, created_at) VALUES ('alba', 'alba@e.es', 'Alba', 'x', 'member', $1)", [T0])
      await db.query("INSERT INTO projects (id, name, kind, owner_id, created_at) VALUES ('atlas', 'Atlas', 'project', 'alba', $1)", [T0])
      const crear = async (title: string, body: string) => (await crearDocumento(db, alba, T0, { project_id: 'atlas', type: 'guia', title, body })).document_id
      const guia = await crear('Publicar la web', 'Antes de publicar se vacía la caché del CDN y se comprueba la portada en el móvil.')
      await crear('Vacaciones del equipo', 'Las vacaciones se piden con un mes de antelación en la hoja compartida.')
      await crear('Receta de paella', 'Arroz, azafrán y caldo de pescado.')
      const e = crearEmbedderOllama(URL_OLLAMA, UMBRAL_BGE_M3, fetch, modelo)
      expect(await indexarPendientes(db, e)).toBe(3)
      expect((await listaSignificado(db, e)('qué hago antes de publicar', alba, {}))[0]).toBe(guia)
      // B4: con el suelo medido, lo que no tiene relación no trae nada y la frase solo trae el documento que responde.
      expect(await listaSignificado(db, e)('zanahoria morada', alba, {})).toEqual([])
      expect(await listaSignificado(db, e)('qué hago antes de publicar', alba, {})).toEqual([guia])
    } finally {
      await db.close()
    }
  }, 120000)
})
