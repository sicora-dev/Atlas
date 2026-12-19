// E14–E16 · Memoria como un cerebro: consolidación, olvido con refuerzo y activación de vecinos (PETICION 10; D7, D8).
import { describe, expect, it } from 'vitest'
import { agenteDe, buscar, crearDoc, crearMundo, darProyecto, enlazar, esperar } from './apoyo/mundo.js'

const DIA = 24 * 3600 * 1000

describe('Memoria', () => {
  it('E14 El agente de Bea propone un hecho a partir de dos episodios; espera en la bandeja y Alba lo corrige y confirma', async () => {
    const m = await crearMundo()
    try {
      await darProyecto(m.alba, m.atlas, 'bea@ejemplo.es', 'write')
      await darProyecto(m.alba, m.atlas, 'carlos@ejemplo.es', 'read')
      const e1 = await crearDoc(m.bea, m.atlas, 'episodio', 'Martes: falló el despliegue', 'La caché vieja tumbó el despliegue.')
      const e2 = await crearDoc(m.bea, m.atlas, 'episodio', 'Jueves: otra vez la caché', 'Volvió a fallar por la caché.')
      const guia = await crearDoc(m.bea, m.atlas, 'guia', 'Cómo desplegar', 'Pasos.')
      const agente = await agenteDe(m, m.bea, 'write')

      const mala = await agente.llamar('consolidation_propose', { project_id: m.atlas, source_document_ids: [e1.document_id, guia.document_id], type: 'hecho', title: 'x', body: 'y' })
      expect(mala).toEqual({ ok: false, error: 'INVALID', status: 200 })
      const p = await agente.llamar('consolidation_propose', {
        project_id: m.atlas,
        source_document_ids: [e1.document_id, e2.document_id],
        type: 'hecho',
        title: 'La caché rompe los despliegues',
        body: 'Hay que vaciar la caché antes de desplegar.',
        tags: ['cache'],
      })
      if (!p.ok) throw new Error(`propuesta: ${p.error}`)
      expect(await buscar(m.alba, 'vaciar')).toEqual([])

      const bandeja = esperar(await m.alba.get('/api/propuestas'), 200)
      expect(bandeja).toHaveLength(1)
      expect(bandeja[0].sources.map((s: { document_id: string }) => s.document_id).sort()).toEqual([e1.document_id, e2.document_id].sort())
      expect(esperar(await m.carlos.get('/api/propuestas'), 200)).toEqual([])

      const hecho = esperar(await m.alba.post(`/api/propuestas/${p.data.proposal_id}/confirmar`, { title: 'La caché de Atlas rompe los despliegues' }), 201)
      expect(hecho.type).toBe('hecho')
      expect(hecho.title).toBe('La caché de Atlas rompe los despliegues')
      expect(hecho.inherits_project).toBe(true)
      expect(hecho.sources.map((s: { document_id: string }) => s.document_id).sort()).toEqual([e1.document_id, e2.document_id].sort())
      const basa = hecho.links.filter((l: { type: string; direction: string }) => l.type === 'se_basa_en' && l.direction === 'out')
      expect(basa).toHaveLength(2)
      esperar(await m.carlos.get(`/api/documentos/${hecho.document_id}`), 200)
      expect(esperar(await m.alba.get('/api/propuestas'), 200)).toEqual([])

      // Una propuesta descartada no crea nada.
      const q = await agente.llamar('consolidation_propose', { project_id: m.atlas, source_document_ids: [e2.document_id], type: 'decision', title: 'Prohibir la caché', body: 'Nunca más caché.' })
      if (!q.ok) throw new Error('propuesta 2')
      esperar(await m.alba.post(`/api/propuestas/${q.data.proposal_id}/descartar`), 204)
      expect(await buscar(m.alba, 'prohibir')).toEqual([])
      expect(esperar(await m.alba.get('/api/propuestas'), 200)).toEqual([])
    } finally {
      await m.app.close()
    }
  })

  it('E15 Lo que Alba usa le sale antes, lo que deja de usar baja sin desaparecer, Bea no se entera y lo fijado va primero', async () => {
    const m = await crearMundo()
    try {
      await darProyecto(m.alba, m.atlas, 'bea@ejemplo.es', 'read')
      const a = await crearDoc(m.alba, m.atlas, 'nota', 'Receta de paella', 'La paella lleva arroz y azafrán.')
      const b = await crearDoc(m.alba, m.atlas, 'nota', 'Receta de paella valenciana', 'Arroz, azafrán, caldo y socarrat.')
      await m.app.indexPending()
      const ids = [a.document_id, b.document_id]
      expect(await buscar(m.alba, 'paella')).toEqual(ids)
      expect(await buscar(m.bea, 'paella')).toEqual(ids)

      // Alba abre la valenciana tres veces: le sube a ella, no a Bea.
      for (let i = 0; i < 3; i++) esperar(await m.alba.get(`/api/documentos/${b.document_id}`), 200)
      expect(await buscar(m.alba, 'paella')).toEqual([b.document_id, a.document_id])
      expect(await buscar(m.bea, 'paella')).toEqual(ids)

      // Salir en una lista de resultados no cuenta como uso.
      for (let i = 0; i < 5; i++) expect(await buscar(m.bea, 'socarrat')).toEqual([b.document_id])
      expect(await buscar(m.bea, 'paella')).toEqual(ids)

      // Sesenta días después, un solo uso reciente de la primera pesa más que tres usos viejos; nada desaparece.
      m.reloj.avanzar(60 * DIA)
      const agente = await agenteDe(m, m.alba, 'write')
      expect((await agente.llamar('memory_mark_used', { document_id: a.document_id })).ok).toBe(true)
      expect(await buscar(m.alba, 'paella')).toEqual([a.document_id, b.document_id])

      // Lo fijado va siempre arriba, para todos.
      esperar(await m.alba.put(`/api/documentos/${b.document_id}/fijado`, { pinned: true }), 200)
      expect(await buscar(m.bea, 'paella')).toEqual([b.document_id, a.document_id])
      expect(await buscar(m.alba, 'paella')).toEqual([b.document_id, a.document_id])
    } finally {
      await m.app.close()
    }
  })

  it('E16 Al pedir contexto, el agente recibe también los vecinos de lo más activo, solo por enlaces visibles y de un salto', async () => {
    const m = await crearMundo()
    try {
      await darProyecto(m.alba, m.atlas, 'bea@ejemplo.es', 'read')
      const g = await crearDoc(m.alba, m.atlas, 'guia', 'Despliegue de Atlas', 'Pasos para el despliegue de Atlas.')
      const h = await crearDoc(m.alba, m.atlas, 'hecho', 'Atlas usa dos servidores', 'Uno principal y otro de reserva.')
      const v = await crearDoc(m.alba, m.boreal, 'concepto', 'Plan de vuelta atrás', 'Qué hacer si algo sale mal.')
      const w = await crearDoc(m.alba, m.boreal, 'nota', 'Teléfonos de guardia', 'A quién llamar de noche.')
      await enlazar(m.alba, g.document_id, h.document_id, 'relaciona')
      await enlazar(m.alba, g.document_id, v.document_id, 'depende_de')
      await enlazar(m.alba, v.document_id, w.document_id, 'relaciona')
      await m.app.indexPending()

      const deAlba = await (await agenteDe(m, m.alba, 'read')).llamar('context_get', { project_id: m.atlas, goal: 'despliegue' })
      if (!deAlba.ok) throw new Error(`context_get: ${deAlba.error}`)
      expect(deAlba.data.stable.map((x) => x.document_id)).toContain(g.document_id)
      const vecinosAlba = deAlba.data.neighbors.map((x) => x.document_id)
      expect(vecinosAlba).toEqual(expect.arrayContaining([v.document_id, h.document_id]))
      expect(vecinosAlba).not.toContain(w.document_id)
      expect(deAlba.data.neighbors.find((x) => x.document_id === v.document_id)?.reason).toContain('Despliegue de Atlas')

      const deBea = await (await agenteDe(m, m.bea, 'read')).llamar('context_get', { project_id: m.atlas, goal: 'despliegue' })
      if (!deBea.ok) throw new Error(`context_get Bea: ${deBea.error}`)
      expect(deBea.data.neighbors.map((x) => x.document_id)).toEqual([h.document_id])
      expect(JSON.stringify(deBea.data)).not.toContain(v.document_id)
      expect(JSON.stringify(deBea.data)).not.toContain('Plan de vuelta atrás')
    } finally {
      await m.app.close()
    }
  })
})
