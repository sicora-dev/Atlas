// E08–E10 · Documentos por funciones, enlaces con tipo y grafo (PETICION 6, 7 y 9; D6d).
import { describe, expect, it } from 'vitest'
import { agenteDe, crearDoc, crearMundo, darProyecto, enlazar, esperar } from './apoyo/mundo.js'

interface Escena {
  nodes: Array<{ document_id: string; degree: number }>
  edges: Array<{ from_document_id: string; to_document_id: string; type: string; cross_project: boolean }>
}
const ordenada = (e: Escena) => ({
  nodes: [...e.nodes].sort((a, b) => a.document_id.localeCompare(b.document_id)),
  edges: [...e.edges].sort((a, b) => `${a.from_document_id}${a.to_document_id}`.localeCompare(`${b.from_document_id}${b.to_document_id}`)),
})

describe('Documentos, enlaces y grafo', () => {
  it('E08 Seis tipos, enlaces con tipo y una edición a la vez sin pisar a nadie', async () => {
    const m = await crearMundo()
    try {
      await darProyecto(m.alba, m.atlas, 'bea@ejemplo.es', 'write')
      const tipos = ['episodio', 'nota', 'hecho', 'decision', 'guia', 'concepto'] as const
      const creados = []
      for (const t of tipos) creados.push(await crearDoc(m.bea, m.atlas, t, `Documento ${t}`, `Texto del ${t}.`))
      expect(creados.map((d) => d.type)).toEqual([...tipos])
      expect((await m.bea.post('/api/documentos', { project_id: m.atlas, type: 'receta', title: 'x', body: 'y', tags: [] })).status).toBe(400)

      const porTipo = new Map(creados.map((d) => [d.type, d]))
      const episodio = porTipo.get('episodio')!
      const hecho = porTipo.get('hecho')!
      const guia = porTipo.get('guia')!
      await enlazar(m.bea, guia.document_id, hecho.document_id, 'depende_de')
      await enlazar(m.bea, episodio.document_id, guia.document_id, 'relaciona')
      const vista = esperar(await m.bea.get(`/api/documentos/${guia.document_id}`), 200)
      expect(vista.links).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ type: 'depende_de', direction: 'out', to_document_id: hecho.document_id }),
          expect.objectContaining({ type: 'relaciona', direction: 'in', from_document_id: episodio.document_id }),
        ]),
      )
      // se_basa_en solo nace de una consolidación; un documento no se enlaza consigo mismo.
      expect((await m.bea.post('/api/enlaces', { from_document_id: guia.document_id, to_document_id: episodio.document_id, type: 'se_basa_en' })).status).toBe(400)
      expect((await m.bea.post('/api/enlaces', { from_document_id: guia.document_id, to_document_id: guia.document_id, type: 'relaciona' })).status).toBe(400)

      // Dos ediciones sobre la misma revisión: la segunda recibe conflicto y no pisa.
      const deAlba = esperar(await m.alba.get(`/api/documentos/${guia.document_id}`), 200)
      const deBea = esperar(await m.bea.get(`/api/documentos/${guia.document_id}`), 200)
      expect(deAlba.revision_id).toBe(deBea.revision_id)
      esperar(await m.alba.patch(`/api/documentos/${guia.document_id}`, { revision_id: deAlba.revision_id, body: 'Versión de Alba.' }), 200)
      expect(esperar(await m.bea.patch(`/api/documentos/${guia.document_id}`, { revision_id: deBea.revision_id, body: 'Versión de Bea.' }), 409)).toEqual({ error: 'CONFLICT' })
      expect(esperar(await m.bea.get(`/api/documentos/${guia.document_id}`), 200).body).toBe('Versión de Alba.')
    } finally {
      await m.app.close()
    }
  })

  it('E09 Un enlace entre Atlas y Boreal solo lo ve quien puede leer los dos extremos', async () => {
    const m = await crearMundo()
    try {
      await darProyecto(m.alba, m.atlas, 'bea@ejemplo.es', 'read')
      const guia = await crearDoc(m.alba, m.atlas, 'guia', 'Despliegue de Atlas', 'Pasos del despliegue.')
      const concepto = await crearDoc(m.alba, m.boreal, 'concepto', 'Plan de vuelta atrás', 'Qué hacer si algo sale mal.')
      await enlazar(m.alba, guia.document_id, concepto.document_id, 'depende_de')

      const deAlba = esperar(await m.alba.get(`/api/documentos/${guia.document_id}`), 200)
      expect(deAlba.links.map((l: { other: { document_id: string } }) => l.other.document_id)).toEqual([concepto.document_id])
      const grafoAlba = esperar(await m.alba.get('/api/grafo'), 200)
      expect(grafoAlba.edges).toEqual([expect.objectContaining({ from_document_id: guia.document_id, to_document_id: concepto.document_id, cross_project: true })])

      const deBea = esperar(await m.bea.get(`/api/documentos/${guia.document_id}`), 200)
      expect(deBea.links).toEqual([])
      expect(JSON.stringify(deBea)).not.toContain(concepto.document_id)
      const grafoBea = esperar(await m.bea.get('/api/grafo'), 200)
      expect(grafoBea.edges).toEqual([])
      expect(JSON.stringify(grafoBea)).not.toContain(concepto.document_id)
      const agente = await agenteDe(m, m.bea, 'write')
      const vecinos = await agente.llamar('graph_neighbors', { document_id: guia.document_id })
      expect(vecinos.ok && vecinos.data.links).toEqual([])
      // Bea solo lee Atlas: no puede enlazar desde la guía.
      const otra = await crearDoc(m.alba, m.atlas, 'hecho', 'Atlas usa dos servidores', 'Uno principal y otro de reserva.')
      expect((await m.bea.post('/api/enlaces', { from_document_id: guia.document_id, to_document_id: otra.document_id, type: 'relaciona' })).status).toBe(403)
    } finally {
      await m.app.close()
    }
  })

  it('E10 El grafo enseña todo lo visible, aislados incluidos, y no cambia para Bea si Alba añade cosas privadas', async () => {
    const m = await crearMundo()
    try {
      await darProyecto(m.alba, m.atlas, 'bea@ejemplo.es', 'read')
      const a = await crearDoc(m.alba, m.atlas, 'guia', 'Guía A', 'Texto A.')
      const b = await crearDoc(m.alba, m.atlas, 'hecho', 'Hecho B', 'Texto B.')
      const c = await crearDoc(m.alba, m.atlas, 'nota', 'Nota C aislada', 'Texto C.')
      const d = await crearDoc(m.alba, m.boreal, 'concepto', 'Concepto D', 'Texto D.')
      await enlazar(m.alba, a.document_id, b.document_id, 'relaciona')
      await enlazar(m.alba, a.document_id, d.document_id, 'parte_de')

      const deAlba: Escena = esperar(await m.alba.get('/api/grafo'), 200)
      expect(deAlba.nodes.map((n) => n.document_id).sort()).toEqual([a, b, c, d].map((x) => x.document_id).sort())
      expect(deAlba.edges).toHaveLength(2)
      const antes: Escena = esperar(await m.bea.get('/api/grafo'), 200)
      expect(antes.nodes.map((n) => n.document_id).sort()).toEqual([a, b, c].map((x) => x.document_id).sort())
      expect(antes.nodes.find((n) => n.document_id === a.document_id)?.degree).toBe(1)

      // Alba añade notas privadas en Atlas y en su personal, enlazadas a la guía A.
      for (let i = 0; i < 3; i++) {
        const p = await crearDoc(m.alba, m.atlas, 'nota', `Privada ${i}`, 'Solo Alba.')
        esperar(await m.alba.put(`/api/documentos/${p.document_id}/herencia`, { inherits_project: false }), 200)
        await enlazar(m.alba, a.document_id, p.document_id, 'relaciona')
      }
      const despues: Escena = esperar(await m.bea.get('/api/grafo'), 200)
      expect(ordenada(despues)).toEqual(ordenada(antes))
      const filtrado: Escena = esperar(await m.alba.get(`/api/grafo?project_ids=${m.boreal}`), 200)
      expect(filtrado.nodes.map((n) => n.document_id)).toEqual([d.document_id])
    } finally {
      await m.app.close()
    }
  })
})
