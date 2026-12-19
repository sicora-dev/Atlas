// E11, E12 y E17 · Búsqueda por significado y conexiones sutiles (PETICION 9; D5, D6e, D9).
import { describe, expect, it } from 'vitest'
import { agenteDe, buscar, crearDoc, crearMundo, darProyecto, enlazar, esperar } from './apoyo/mundo.js'

describe('Significado', () => {
  it('E11 Alba encuentra «Cómo tramitar un despido» buscando «baja de un empleado»; Bea, sin acceso, no', async () => {
    const m = await crearMundo()
    try {
      const guia = await crearDoc(m.alba, m.atlas, 'guia', 'Cómo tramitar un despido', 'Pasos con la gestoría y plazos de preaviso.')
      const paella = await crearDoc(m.alba, m.atlas, 'nota', 'Receta de paella', 'Arroz, azafrán y caldo.')
      expect(await m.app.indexPending()).toBe(2)

      const r = esperar(await m.alba.get(`/api/buscar?q=${encodeURIComponent('baja de un empleado')}`), 200)
      expect(r.results.map((x: { document: { document_id: string } }) => x.document.document_id)).toEqual([guia.document_id])
      expect(r.results[0].match).toBe('significado')
      expect(JSON.stringify(r)).not.toContain(paella.document_id)

      expect(await buscar(m.bea, 'baja de un empleado')).toEqual([])
      expect(await buscar(m.bea, 'despido')).toEqual([])
      const agente = await agenteDe(m, m.bea, 'read')
      const s = await agente.llamar('document_search', { q: 'baja de un empleado' })
      expect(s.ok && s.data.results).toEqual([])

      await darProyecto(m.alba, m.atlas, 'bea@ejemplo.es', 'read')
      expect(await buscar(m.bea, 'baja de un empleado')).toEqual([guia.document_id])
    } finally {
      await m.app.close()
    }
  })

  it('E12 Si el servicio de significado no responde, se guarda igual, se busca por palabras y se indexa al volver', async () => {
    const m = await crearMundo()
    try {
      m.embedder.caido = true
      const guia = await crearDoc(m.alba, m.atlas, 'guia', 'Cómo tramitar un despido', 'Pasos con la gestoría y plazos de preaviso.')
      expect(guia.indexed).toBe(false)
      expect(await m.app.indexPending()).toBe(0)
      expect(await buscar(m.alba, 'despido')).toEqual([guia.document_id])
      expect(await buscar(m.alba, 'baja de un empleado')).toEqual([])

      m.embedder.caido = false
      expect(await m.app.indexPending()).toBe(1)
      expect(await buscar(m.alba, 'baja de un empleado')).toEqual([guia.document_id])
      expect(esperar(await m.alba.get(`/api/documentos/${guia.document_id}`), 200).indexed).toBe(true)
    } finally {
      await m.app.close()
    }
  })

  it('E17 Alba ve sugerido un documento de Boreal que dice lo mismo con otras palabras, lo confirma; a Bea nunca se le sugiere lo que no lee', async () => {
    const m = await crearMundo()
    try {
      await darProyecto(m.alba, m.atlas, 'bea@ejemplo.es', 'read')
      const x = await crearDoc(m.alba, m.atlas, 'guia', 'Revertir una entrega fallida', 'Deshacer los cambios publicados.')
      const y = await crearDoc(m.alba, m.boreal, 'guia', 'Restaurar la copia de ayer', 'Recuperar el servidor tras un error.')
      const z = await crearDoc(m.alba, m.boreal, 'nota', 'Menú de la cena de empresa', 'Croquetas y tarta.')
      const mismoProyecto = await crearDoc(m.alba, m.atlas, 'nota', 'Deshacer cambios en Atlas', 'Revertir lo publicado.')
      await m.app.indexPending()

      const sug = esperar(await m.alba.get(`/api/documentos/${x.document_id}/sugerencias`), 200)
      const ids = sug.map((s: { document: { document_id: string } }) => s.document.document_id)
      expect(ids).toContain(y.document_id)
      expect(ids).not.toContain(z.document_id)
      expect(ids).not.toContain(mismoProyecto.document_id)
      expect(sug.length).toBeLessThanOrEqual(5)
      for (const s of sug) {
        expect(s.document.project_id).not.toBe(m.atlas)
        expect(s.reason.length).toBeGreaterThan(0)
      }

      await enlazar(m.alba, x.document_id, y.document_id, 'relaciona')
      const tras = esperar(await m.alba.get(`/api/documentos/${x.document_id}/sugerencias`), 200)
      expect(tras.map((s: { document: { document_id: string } }) => s.document.document_id)).not.toContain(y.document_id)
      const vista = esperar(await m.alba.get(`/api/documentos/${x.document_id}`), 200)
      expect(vista.links.map((l: { other: { document_id: string } }) => l.other.document_id)).toEqual([y.document_id])

      // Bea lee Atlas pero no Boreal: ninguna sugerencia de Boreal, ni en la web ni en su agente.
      const deBea = esperar(await m.bea.get(`/api/documentos/${x.document_id}/sugerencias`), 200)
      expect(deBea).toEqual([])
      const agente = await agenteDe(m, m.bea, 'read')
      const s = await agente.llamar('association_suggest', { document_id: x.document_id })
      expect(s.ok && s.data.suggestions).toEqual([])
    } finally {
      await m.app.close()
    }
  })
})
