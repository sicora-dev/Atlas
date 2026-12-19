// E02–E07 · Privacidad y permisos (PETICION 4, 5 y 8; D1, D3, D6a, D6b, D6c, D6f).
import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { Navegador } from './apoyo/clientes.js'
import { agenteDe, buscar, crearDoc, crearMundo, darProyecto, esperar, personal, yo } from './apoyo/mundo.js'

describe('Privacidad y permisos', () => {
  it('E02 Nadie ve el cerebro personal de Bea, tampoco Alba como administradora, y oculto = inexistente', async () => {
    const m = await crearMundo()
    try {
      const pBea = await personal(m.bea)
      const nota = await crearDoc(m.bea, pBea, 'nota', 'Cita con la doctora', 'El martes veo a la doctora Sanz.', ['salud'])

      // Por su identificador: misma respuesta que un documento o proyecto que no existe.
      const oculto = await m.alba.get(`/api/documentos/${nota.document_id}`)
      const inexistente = await m.alba.get(`/api/documentos/${randomUUID()}`)
      expect(oculto.status).toBe(404)
      expect(oculto.texto).toBe(inexistente.texto)
      const pOculto = await m.alba.get(`/api/proyectos/${pBea}`)
      const pInexistente = await m.alba.get(`/api/proyectos/${randomUUID()}`)
      expect(pOculto.status).toBe(404)
      expect(pOculto.texto).toBe(pInexistente.texto)

      // Ni buscando, ni en el grafo, ni en su lista de proyectos.
      expect(await buscar(m.alba, 'doctora')).toEqual([])
      const grafo = esperar(await m.alba.get('/api/grafo'), 200)
      expect(JSON.stringify(grafo)).not.toContain(nota.document_id)
      const proyectos = esperar(await m.alba.get('/api/proyectos'), 200)
      expect(JSON.stringify(proyectos)).not.toContain(pBea)
      // Tampoco puede meterlo en el alcance de una clave suya.
      expect((await m.alba.post('/api/claves', { name: 'x', project_ids: [pBea], permission: 'read' })).status).toBe(404)

      // Ni desde su agente.
      const agente = await agenteDe(m, m.alba, 'write')
      const g1 = await agente.llamar('document_get', { document_id: nota.document_id })
      const g2 = await agente.llamar('document_get', { document_id: randomUUID() })
      expect(g1).toEqual({ ok: false, error: 'NOT_FOUND', status: 200 })
      expect(g2).toEqual(g1)
      const s = await agente.llamar('document_search', { q: 'doctora' })
      expect(s.ok && s.data.results).toEqual([])

      // El cerebro personal no se puede compartir ni publicar.
      expect((await m.bea.put(`/api/documentos/${nota.document_id}/publico`, { is_public: true })).status).toBe(403)
      expect((await m.bea.put(`/api/documentos/${nota.document_id}/accesos`, { email: 'alba@ejemplo.es', permission: 'read' })).status).toBe(403)
      expect((await m.bea.put(`/api/proyectos/${pBea}/accesos`, { email: 'alba@ejemplo.es', permission: 'read' })).status).toBe(403)
      expect((await m.alba.get(`/api/documentos/${nota.document_id}`)).status).toBe(404)
    } finally {
      await m.app.close()
    }
  })

  it('E03 Con lectura de Atlas, Bea lee y busca Atlas pero no edita, no crea y nunca ve Boreal', async () => {
    const m = await crearMundo()
    try {
      const gAtlas = await crearDoc(m.alba, m.atlas, 'guia', 'Despliegue de Atlas', 'Pasos para el despliegue de Atlas.')
      const gBoreal = await crearDoc(m.alba, m.boreal, 'guia', 'Despliegue de Boreal', 'Pasos para el despliegue de Boreal.')
      await darProyecto(m.alba, m.atlas, 'bea@ejemplo.es', 'read')

      const proyectos = esperar(await m.bea.get('/api/proyectos'), 200)
      const atlas = proyectos.find((p: { project_id: string }) => p.project_id === m.atlas)
      expect(atlas.my_access).toBe('read')
      expect(proyectos.some((p: { project_id: string }) => p.project_id === m.boreal)).toBe(false)

      const doc = esperar(await m.bea.get(`/api/documentos/${gAtlas.document_id}`), 200)
      expect(doc.can_write).toBe(false)
      expect(esperar(await m.bea.patch(`/api/documentos/${gAtlas.document_id}`, { revision_id: doc.revision_id, body: 'otro' }), 403)).toEqual({ error: 'FORBIDDEN' })
      expect((await m.bea.post('/api/documentos', { project_id: m.atlas, type: 'nota', title: 'Mía', body: 'x', tags: [] })).status).toBe(403)

      expect(await buscar(m.bea, 'despliegue')).toEqual([gAtlas.document_id])
      expect(await buscar(m.bea, 'despliegue', `&project_ids=${m.boreal}`)).toEqual([])
      expect((await m.bea.get(`/api/documentos/${gBoreal.document_id}`)).status).toBe(404)

      const agente = await agenteDe(m, m.bea, 'read')
      const s = await agente.llamar('document_search', { q: 'despliegue' })
      expect(s.ok && s.data.results.map((r) => r.document_id)).toEqual([gAtlas.document_id])
    } finally {
      await m.app.close()
    }
  })

  it('E04 Alba da y quita escritura a Bea y el cambio vale en la siguiente llamada, en la web y en su agente', async () => {
    const m = await crearMundo()
    try {
      const guia = await crearDoc(m.alba, m.atlas, 'guia', 'Cómo reiniciar el servidor', 'Primero avisa al equipo.')
      await darProyecto(m.alba, m.atlas, 'bea@ejemplo.es', 'write')
      const agente = await agenteDe(m, m.bea, 'write')

      const r1 = esperar(await m.bea.patch(`/api/documentos/${guia.document_id}`, { revision_id: guia.revision_id, body: 'Primero avisa. Luego reinicia.' }), 200)
      const u = await agente.llamar('document_update', { document_id: guia.document_id, revision_id: r1.revision_id, title: 'Cómo reiniciar el servidor de Atlas' })
      expect(u.ok).toBe(true)
      const actual = esperar(await m.bea.get(`/api/documentos/${guia.document_id}`), 200)

      // Alba la baja a lectura: la sesión y la clave de Bea siguen abiertas, pero ya no editan.
      await darProyecto(m.alba, m.atlas, 'bea@ejemplo.es', 'read')
      expect((await m.bea.patch(`/api/documentos/${guia.document_id}`, { revision_id: actual.revision_id, body: 'cambio' })).status).toBe(403)
      const u2 = await agente.llamar('document_update', { document_id: guia.document_id, revision_id: actual.revision_id, body: 'cambio' })
      expect(u2).toEqual({ ok: false, error: 'FORBIDDEN', status: 200 })
      esperar(await m.bea.get(`/api/documentos/${guia.document_id}`), 200)

      // Alba le quita el acceso: deja de verla en todas partes.
      const beaId = await yo(m.bea)
      esperar(await m.alba.del(`/api/proyectos/${m.atlas}/accesos/${beaId}`), 200)
      expect((await m.bea.get(`/api/documentos/${guia.document_id}`)).status).toBe(404)
      expect(await buscar(m.bea, 'reiniciar')).toEqual([])
      expect(await agente.llamar('document_get', { document_id: guia.document_id })).toEqual({ ok: false, error: 'NOT_FOUND', status: 200 })
    } finally {
      await m.app.close()
    }
  })

  it('E05 Alba comparte solo una guía con Carlos: del proyecto Atlas solo ve esa guía', async () => {
    const m = await crearMundo()
    try {
      const guia = await crearDoc(m.alba, m.atlas, 'guia', 'Despliegue de Atlas', 'Pasos del despliegue.')
      const nota = await crearDoc(m.alba, m.atlas, 'nota', 'Ideas sueltas de Atlas', 'Cosas por pensar.')
      await crearDoc(m.alba, m.atlas, 'hecho', 'Atlas usa dos servidores', 'Uno principal y otro de reserva.')
      esperar(await m.alba.put(`/api/documentos/${guia.document_id}/accesos`, { email: 'carlos@ejemplo.es', permission: 'read' }), 200)

      esperar(await m.carlos.get(`/api/documentos/${guia.document_id}`), 200)
      expect((await m.carlos.get(`/api/documentos/${nota.document_id}`)).status).toBe(404)
      const proyectos = esperar(await m.carlos.get('/api/proyectos'), 200)
      const atlas = proyectos.find((p: { project_id: string }) => p.project_id === m.atlas)
      expect(atlas.my_access).toBe('documents')
      expect(atlas.visible_count).toBe(1)
      const lista = esperar(await m.carlos.get(`/api/proyectos/${m.atlas}/documentos`), 200)
      expect(lista.map((d: { document_id: string }) => d.document_id)).toEqual([guia.document_id])
      expect(await buscar(m.carlos, 'Atlas')).toEqual([guia.document_id])
      const grafo = esperar(await m.carlos.get('/api/grafo'), 200)
      expect(grafo.nodes.map((n: { document_id: string }) => n.document_id)).toEqual([guia.document_id])
      expect((await m.carlos.get(`/api/proyectos/${m.atlas}/accesos`)).status).toBe(403)
    } finally {
      await m.app.close()
    }
  })

  it('E06 Una nota de Atlas marcada como solo de Alba no deja rastro para Bea, y la búsqueda filtra antes de limitar', async () => {
    const m = await crearMundo()
    try {
      await darProyecto(m.alba, m.atlas, 'bea@ejemplo.es', 'read')
      const g1 = await crearDoc(m.alba, m.atlas, 'guia', 'Informe mensual', 'Cómo preparar el informe del mes.')
      const g2 = await crearDoc(m.alba, m.atlas, 'guia', 'Informe anual', 'Cómo preparar el informe del año.')
      const privadas: string[] = []
      for (let i = 0; i < 30; i++) {
        const n = await crearDoc(m.alba, m.atlas, 'nota', `Informe privado ${i}`, `Informe informe informe ${i}`)
        esperar(await m.alba.put(`/api/documentos/${n.document_id}/herencia`, { inherits_project: false }), 200)
        privadas.push(n.document_id)
      }
      const r = esperar(await m.bea.get('/api/buscar?q=informe&limit=5'), 200)
      expect(r.results.map((x: { document: { document_id: string } }) => x.document.document_id).sort()).toEqual([g1.document_id, g2.document_id].sort())
      expect(r.next_cursor).toBeNull()
      const lista = esperar(await m.bea.get(`/api/proyectos/${m.atlas}/documentos`), 200)
      expect(lista).toHaveLength(2)
      const atlas = esperar(await m.bea.get(`/api/proyectos/${m.atlas}`), 200)
      expect(atlas.visible_count).toBe(2)
      const grafo = esperar(await m.bea.get('/api/grafo'), 200)
      expect(grafo.nodes).toHaveLength(2)
      expect((await m.bea.get(`/api/documentos/${privadas[0]}`)).status).toBe(404)
      // Alba sí las ve todas, por páginas.
      const a = esperar(await m.alba.get('/api/buscar?q=informe&limit=20'), 200)
      expect(a.results).toHaveLength(20)
      expect(typeof a.next_cursor).toBe('string')
    } finally {
      await m.app.close()
    }
  })

  it('E07 Lo publicado lo leen todas las cuentas, nunca alguien sin cuenta, y solo el titular lo publica', async () => {
    const m = await crearMundo()
    try {
      const g = await crearDoc(m.alba, m.boreal, 'guia', 'Bienvenida al equipo', 'Lee esto el primer día.')
      expect((await m.carlos.get(`/api/documentos/${g.document_id}`)).status).toBe(404)
      const pub = esperar(await m.alba.put(`/api/documentos/${g.document_id}/publico`, { is_public: true }), 200)
      expect(pub.is_public).toBe(true)
      esperar(await m.carlos.get(`/api/documentos/${g.document_id}`), 200)
      expect(await buscar(m.carlos, 'bienvenida')).toEqual([g.document_id])

      const anonimo = new Navegador(m.app)
      expect(esperar(await anonimo.get(`/api/documentos/${g.document_id}`), 401)).toEqual({ error: 'UNAUTHENTICATED' })
      expect((await anonimo.get('/api/buscar?q=bienvenida')).status).toBe(401)
      expect((await anonimo.get('/api/grafo')).status).toBe(401)

      expect((await m.bea.put(`/api/documentos/${g.document_id}/publico`, { is_public: false })).status).toBe(403)
      esperar(await m.alba.put(`/api/documentos/${g.document_id}/publico`, { is_public: false }), 200)
      expect((await m.carlos.get(`/api/documentos/${g.document_id}`)).status).toBe(404)
    } finally {
      await m.app.close()
    }
  })
})
