// Datos de ejemplo: cuatro proyectos más el cerebro personal de Alba, unos 60 documentos,
// enlaces dentro de cada proyecto y algunos entre proyectos. Todo es ficticio.
import type { AccountRow, AgentSession, DocType, Invitation, LinkType, McpKey, Permission, Proposal } from '../api/tipos'

export const YO = 'u-alba'

export const CUENTAS: AccountRow[] = [
  { user_id: 'u-alba', email: 'alba@ejemplo.es', display_name: 'Alba Ruiz', role: 'admin', status: 'active', created_at: '2026-11-02' },
  { user_id: 'u-bea', email: 'bea@ejemplo.es', display_name: 'Bea Martín', role: 'member', status: 'active', created_at: '2026-11-20' },
  { user_id: 'u-carlos', email: 'carlos@ejemplo.es', display_name: 'Carlos Peña', role: 'member', status: 'active', created_at: '2026-11-21' },
  { user_id: 'u-dani', email: 'dani@ejemplo.es', display_name: 'Dani Soto', role: 'member', status: 'disabled', created_at: '2026-12-01' },
]

export interface ProyectoEjemplo {
  project_id: string
  name: string
  kind: 'personal' | 'project'
  owner_id: string
  /** Acceso de Alba si no es suya. */
  grant?: Permission
}

export const PROYECTOS: ProyectoEjemplo[] = [
  { project_id: 'p-personal', name: 'Mi cerebro', kind: 'personal', owner_id: 'u-alba' },
  { project_id: 'p-boreal', name: 'Boreal', kind: 'project', owner_id: 'u-alba' },
  { project_id: 'p-faro', name: 'Faro', kind: 'project', owner_id: 'u-alba' },
  { project_id: 'p-brujula', name: 'Brújula', kind: 'project', owner_id: 'u-carlos', grant: 'write' },
  { project_id: 'p-cosecha', name: 'Cosecha', kind: 'project', owner_id: 'u-bea', grant: 'read' },
]

type Fila = [id: string, type: DocType, title: string, tags: string[], body: string, extra?: { pinned?: boolean; is_public?: boolean; quiet?: boolean; days?: number }]

const P = 'p-personal', A = 'p-boreal', F = 'p-faro', B = 'p-brujula', C = 'p-cosecha'

export const DOCS: Record<string, Fila[]> = {
  [P]: [
    ['d-p1', 'concepto', 'Cómo trabajo mejor', ['foco', 'rutina'], 'Trabajo mejor por la mañana, con una sola tarea a la vista y el móvil lejos. Las reuniones, después de comer.\n\nCuando algo me cuesta empezar, lo parto en un paso de diez minutos.', { pinned: true, days: 3 }],
    ['d-p2', 'nota', 'Ideas sueltas para el viaje de enero', ['viaje'], 'Mirar trenes a Lisboa. Preguntar a Bea si viene.', { quiet: true, days: 40 }],
    ['d-p3', 'guia', 'Cómo preparo una propuesta para un cliente', ['clientes', 'ventas'], '1. Escucho qué problema tiene, con sus palabras.\n2. Escribo el problema en una frase.\n3. Propongo la versión más pequeña que lo resuelve.\n4. Pongo precio cerrado y plazo.', { days: 8 }],
    ['d-p4', 'decision', 'No acepto proyectos sin un responsable del lado del cliente', ['clientes'], 'Sin una persona que decida, los proyectos se alargan. Desde noviembre lo pido antes de firmar.', { days: 20 }],
    ['d-p5', 'episodio', 'Llamada con la gestoría sobre el IVA', ['impuestos'], 'Me explicaron que el modelo 303 va por trimestres. Me pidieron las facturas antes del día 10.', { days: 12 }],
    ['d-p6', 'hecho', 'El modelo 303 se presenta cada trimestre', ['impuestos'], 'Se presenta en abril, julio, octubre y enero, hasta el día 20.', { days: 11 }],
    ['d-p7', 'nota', 'Libros pendientes', ['lectura'], 'Pensar rápido, pensar despacio. Hábitos atómicos.', { quiet: true, days: 60 }],
    ['d-p8', 'concepto', 'Precio cerrado', ['ventas', 'clientes'], 'Un precio que no cambia aunque el trabajo dure más. Obliga a acotar bien el alcance.', { days: 15 }],
    ['d-p9', 'episodio', 'Revisión semanal del 14 de diciembre', ['rutina'], 'Cerré Boreal v2. Faro va retrasado una semana por las pruebas en Android.', { days: 4 }],
    ['d-p10', 'guia', 'Mi revisión de los viernes', ['rutina', 'foco'], 'Repaso lo que terminé, lo que se quedó a medias y lo que toca el lunes. Máximo 20 minutos.', { days: 6 }],
  ],
  [A]: [
    ['d-a1', 'concepto', 'Plan de vuelta atrás', ['despliegue', 'seguridad'], 'Antes de publicar un cambio grande sabemos cómo deshacerlo en menos de cinco minutos.', { pinned: true, days: 5 }],
    ['d-a2', 'guia', 'Devolver una entrega', ['despliegue'], '1. Avisar en el canal del equipo.\n2. Volver a la versión anterior desde el panel.\n3. Comprobar que la web carga.\n4. Escribir qué pasó en un episodio.', { days: 9, is_public: true }],
    ['d-a3', 'decision', 'Las reservas se confirman por correo, no por SMS', ['reservas', 'avisos'], 'El SMS costaba 0,07 € por aviso y la mitad de los clientes no lo leía. El correo llega igual y no cuesta.', { days: 14 }],
    ['d-a4', 'episodio', 'Caída de la web el 3 de diciembre', ['incidencia', 'despliegue'], 'La web estuvo caída 40 minutos tras publicar el cambio de horarios. Volvimos atrás y funcionó.', { days: 15 }],
    ['d-a5', 'episodio', 'Fallo del pago con tarjeta en la reserva', ['pagos', 'incidencia'], 'Tres clientes no pudieron pagar el sábado. El banco había cambiado la dirección de aviso.', { days: 10 }],
    ['d-a6', 'hecho', 'El banco avisa de los pagos en una dirección fija', ['pagos'], 'Si cambia esa dirección, los pagos se cobran pero la reserva no se confirma.', { days: 9 }],
    ['d-a7', 'guia', 'Cómo dar de alta un restaurante nuevo', ['alta', 'reservas'], 'Pedir nombre, horario, mesas y una foto. Crear la ficha y revisar el horario con el dueño.', { days: 25 }],
    ['d-a8', 'concepto', 'Reserva', ['reservas'], 'Una mesa, una hora y un número de personas a nombre de alguien. Puede estar pendiente, confirmada o cancelada.', { days: 30 }],
    ['d-a9', 'decision', 'Un solo horario por restaurante', ['reservas'], 'Los horarios por temporada confundían. Si cambia, se edita el único horario.', { days: 22 }],
    ['d-a10', 'nota', 'Revisar textos de la página de inicio', ['textos'], 'Bea dice que «Reserva ya» suena a agobio.', { quiet: true, days: 35 }],
    ['d-a11', 'hecho', 'Los sábados entran la mitad de las reservas', ['reservas', 'datos'], 'Entre noviembre y diciembre, el 48 % de las reservas se hicieron en sábado.', { days: 7 }],
    ['d-a12', 'episodio', 'Reunión con La Tasca sobre cancelaciones', ['clientes', 'reservas'], 'Quieren cobrar 5 € si alguien no aparece. Quedamos en estudiarlo.', { days: 2 }],
    ['d-a13', 'decision', 'Publicar solo de lunes a jueves', ['despliegue'], 'Tras la caída del día 3, no se publican cambios en fin de semana.', { days: 13 }],
  ],
  [F]: [
    ['d-f1', 'concepto', 'Aviso de turno', ['avisos', 'turnos'], 'Mensaje que recibe una persona cuando le toca trabajar al día siguiente.', { days: 6 }],
    ['d-f2', 'guia', 'Restaurar una versión de la app', ['despliegue', 'móvil'], 'Desde la tienda de aplicaciones se retira la versión nueva y se vuelve a dar la anterior. Tarda unas horas.', { days: 10 }],
    ['d-f3', 'decision', 'La app funciona sin conexión', ['móvil'], 'Los cuadrantes se guardan en el teléfono. Mucha gente trabaja en sótanos sin cobertura.', { pinned: true, days: 18 }],
    ['d-f4', 'episodio', 'Pruebas en Android con el equipo de cocina', ['móvil', 'pruebas'], 'En dos teléfonos antiguos el aviso llegaba con una hora de retraso.', { days: 5 }],
    ['d-f5', 'hecho', 'Android retrasa los avisos en modo ahorro', ['móvil', 'avisos'], 'Con el ahorro de batería activo, los avisos pueden llegar hasta una hora tarde.', { days: 4 }],
    ['d-f6', 'guia', 'Cómo publicar en la tienda de Android', ['despliegue', 'móvil'], 'Subir la versión, rellenar novedades en español y enviarla a revisión. Suele tardar un día.', { days: 16 }],
    ['d-f7', 'concepto', 'Cuadrante', ['turnos'], 'La tabla de quién trabaja cada día y a qué hora.', { days: 28 }],
    ['d-f8', 'episodio', 'Queja de un encargado por turnos duplicados', ['turnos', 'incidencia'], 'Un cambio hecho a la vez desde dos teléfonos dejó dos turnos iguales.', { days: 9 }],
    ['d-f9', 'decision', 'Un cambio de turno lo aprueba el encargado', ['turnos'], 'Evita cambios cruzados sin que nadie se entere.', { days: 20 }],
    ['d-f10', 'nota', 'Probar avisos en iPhone 8', ['móvil', 'pruebas'], 'Pedir prestado el de Carlos.', { quiet: true, days: 31 }],
    ['d-f11', 'hecho', 'Dos ediciones a la vez pueden pisarse', ['turnos', 'datos'], 'Si dos personas cambian el mismo turno sin conexión, gana la última en sincronizar.', { days: 8 }],
    ['d-f13', 'nota', 'Ideas para el aviso de vacaciones', ['avisos'], 'Que avise una semana antes de que empiecen.', { quiet: true, days: 50 }],
    ['d-f12', 'guia', 'Qué hacer si un aviso no llega', ['avisos', 'soporte'], 'Pedir que quiten el ahorro de batería para la app y que abran la app una vez.', { days: 3 }],
  ],
  [B]: [
    ['d-b1', 'concepto', 'Factura rectificativa', ['facturas'], 'La que corrige una factura ya emitida. No se borra la primera: se emite otra que la corrige.', { days: 12 }],
    ['d-b2', 'guia', 'Cómo emitir una factura rectificativa', ['facturas'], 'Abrir la factura original, pulsar «Corregir», explicar el motivo y emitir.', { days: 11 }],
    ['d-b3', 'decision', 'Numeración separada para rectificativas', ['facturas', 'impuestos'], 'La gestoría lo pide así: serie R, con su propia numeración.', { days: 19 }],
    ['d-b4', 'episodio', 'Cliente pidió anular una factura de octubre', ['facturas', 'clientes'], 'No se puede anular. Le hicimos una rectificativa por el total.', { days: 14 }],
    ['d-b5', 'hecho', 'Las facturas no se pueden borrar', ['facturas', 'impuestos'], 'La ley obliga a conservarlas. Solo se corrigen.', { pinned: true, days: 30 }],
    ['d-b6', 'guia', 'Cierre de trimestre', ['impuestos'], 'Revisar facturas emitidas y recibidas, exportar el libro y mandarlo a la gestoría antes del día 10.', { days: 7 }],
    ['d-b7', 'episodio', 'Exportación del libro de facturas falló', ['impuestos', 'incidencia'], 'El archivo salía vacío si había facturas sin cliente. Se arregló el 9 de diciembre.', { days: 9 }],
    ['d-b8', 'nota', 'Preguntar por el nuevo formato Verifactu', ['impuestos'], 'Carlos cree que obliga desde julio.', { quiet: true, days: 45 }],
    ['d-b9', 'concepto', 'Serie de facturación', ['facturas'], 'Grupo de facturas con su propia numeración seguida.', { days: 26 }],
    ['d-b10', 'decision', 'Restaurar una copia solo con dos personas', ['seguridad', 'datos'], 'Restaurar datos de facturación lo hacen dos personas a la vez para no perder nada.', { days: 17 }],
    ['d-b11', 'guia', 'Devolver la base de datos a ayer', ['seguridad', 'datos', 'despliegue'], 'Avisar a todo el equipo, parar la app, restaurar la copia de anoche y comprobar las últimas facturas.', { days: 15 }],
    ['d-b12', 'hecho', 'La gestoría necesita el libro antes del día 10', ['impuestos'], 'Si llega después, no les da tiempo a presentar el 303.', { days: 7 }],
  ],
  [C]: [
    ['d-c1', 'concepto', 'Pedido semanal', ['pedidos'], 'Lo que cada tienda pide a la huerta para la semana siguiente.', { days: 10 }],
    ['d-c2', 'guia', 'Cómo se prepara el reparto del lunes', ['reparto'], 'El domingo por la tarde se cierra el pedido, se imprime la hoja de ruta y se cargan las cajas.', { days: 8 }],
    ['d-c3', 'decision', 'Los pedidos se cierran el domingo a las 18:00', ['pedidos'], 'Antes se cerraban el lunes y el reparto salía tarde.', { days: 21 }],
    ['d-c4', 'episodio', 'Reparto del 9 de diciembre llegó tarde', ['reparto', 'incidencia'], 'La furgoneta pinchó. Avisamos a las tiendas por teléfono una a una.', { days: 9 }],
    ['d-c5', 'hecho', 'Las tiendas prefieren un aviso por escrito', ['avisos', 'clientes'], 'Cuando hay retraso, el mensaje escrito evita llamadas repetidas.', { days: 8 }],
    ['d-c6', 'guia', 'Avisar de un retraso en el reparto', ['avisos', 'reparto'], 'Mandar un mensaje a todas las tiendas con la hora nueva. Si cambia otra vez, otro mensaje.', { days: 6 }],
    ['d-c7', 'nota', 'Cajas reutilizables', ['reparto'], 'Probar con tres tiendas en enero.', { quiet: true, days: 33 }],
    ['d-c8', 'concepto', 'Hoja de ruta', ['reparto'], 'El orden de las tiendas en el reparto, con dirección y hora aproximada.', { days: 18 }],
    ['d-c9', 'episodio', 'Tienda de la calle Mayor pidió doble por error', ['pedidos', 'incidencia'], 'Se dieron cuenta el martes. Devolvimos la mitad.', { days: 13 }],
    ['d-c10', 'decision', 'Confirmar por escrito los pedidos grandes', ['pedidos'], 'Si un pedido dobla lo habitual, se llama para confirmarlo.', { days: 12 }],
    ['d-c11', 'hecho', 'La furgoneta pasa la revisión en marzo', ['reparto'], 'La revisión cae el 14 de marzo. Ese lunes el reparto lo hace la furgoneta de alquiler.', { days: 16 }],
    ['d-c12', 'guia', 'Cómo dar de alta una tienda nueva', ['alta', 'pedidos'], 'Pedir dirección, horario de carga y persona de contacto. Añadirla a la hoja de ruta.', { days: 19 }],
  ],
}

export const ENLACES: [from: string, to: string, type: LinkType][] = [
  // Personal
  ['d-p3', 'd-p8', 'depende_de'], ['d-p4', 'd-p3', 'relaciona'], ['d-p6', 'd-p5', 'se_basa_en'], ['d-p10', 'd-p1', 'se_basa_en'],
  ['d-p9', 'd-p10', 'parte_de'], ['d-p8', 'd-p3', 'relaciona'],
  // Boreal
  ['d-a2', 'd-a1', 'parte_de'], ['d-a4', 'd-a2', 'relaciona'], ['d-a13', 'd-a4', 'se_basa_en'], ['d-a6', 'd-a5', 'se_basa_en'],
  ['d-a7', 'd-a8', 'depende_de'], ['d-a3', 'd-a8', 'relaciona'], ['d-a9', 'd-a8', 'parte_de'], ['d-a11', 'd-a8', 'relaciona'],
  ['d-a12', 'd-a8', 'relaciona'], ['d-a13', 'd-a1', 'depende_de'], ['d-a10', 'd-a3', 'contradice'],
  // Faro
  ['d-f5', 'd-f4', 'se_basa_en'], ['d-f12', 'd-f5', 'depende_de'], ['d-f12', 'd-f1', 'parte_de'], ['d-f2', 'd-f6', 'relaciona'],
  ['d-f9', 'd-f8', 'se_basa_en'], ['d-f11', 'd-f8', 'se_basa_en'], ['d-f9', 'd-f7', 'parte_de'], ['d-f3', 'd-f11', 'relaciona'],
  ['d-f1', 'd-f7', 'relaciona'], ['d-f10', 'd-f4', 'relaciona'], ['d-f3', 'd-f7', 'relaciona'],
  // Brújula
  ['d-b2', 'd-b1', 'depende_de'], ['d-b3', 'd-b9', 'parte_de'], ['d-b4', 'd-b2', 'relaciona'], ['d-b5', 'd-b1', 'relaciona'],
  ['d-b6', 'd-b12', 'depende_de'], ['d-b12', 'd-b7', 'relaciona'], ['d-b11', 'd-b10', 'depende_de'], ['d-b1', 'd-b9', 'relaciona'],
  ['d-b8', 'd-b3', 'relaciona'],
  // Cosecha
  ['d-c2', 'd-c8', 'depende_de'], ['d-c2', 'd-c3', 'depende_de'], ['d-c5', 'd-c4', 'se_basa_en'], ['d-c6', 'd-c5', 'depende_de'],
  ['d-c10', 'd-c9', 'se_basa_en'], ['d-c12', 'd-c8', 'depende_de'], ['d-c11', 'd-c2', 'relaciona'], ['d-c12', 'd-a7', 'relaciona'], ['d-c3', 'd-c1', 'parte_de'], ['d-c10', 'd-c1', 'relaciona'], ['d-c7', 'd-c2', 'relaciona'],
  // Entre proyectos
  ['d-f2', 'd-a1', 'relaciona'], ['d-b11', 'd-a1', 'relaciona'], ['d-p6', 'd-b12', 'relaciona'], ['d-p8', 'd-b1', 'relaciona'],
  ['d-c6', 'd-f12', 'relaciona'], ['d-a3', 'd-c5', 'relaciona'], ['d-p9', 'd-f4', 'relaciona'], ['d-a13', 'd-f6', 'contradice'],
  ['d-b6', 'd-p6', 'depende_de'],
]

/** Accesos que Alba ha dado en sus proyectos y documentos. */
export const ACCESOS_PROYECTO: Record<string, { user_id: string; permission: Permission }[]> = {
  'p-boreal': [{ user_id: 'u-bea', permission: 'read' }, { user_id: 'u-carlos', permission: 'write' }],
  'p-faro': [{ user_id: 'u-carlos', permission: 'read' }],
}
export const ACCESOS_DOCUMENTO: Record<string, { user_id: string; permission: Permission }[]> = {
  'd-a2': [{ user_id: 'u-bea', permission: 'write' }],
}
/** Documentos que heredan el acceso de su proyecto. */
export const HEREDAN = new Set(['d-a1', 'd-a2', 'd-a3', 'd-a7', 'd-a8', 'd-a9', 'd-a11', 'd-a13', 'd-f1', 'd-f3', 'd-f7', 'd-f9'])

export const PROPUESTAS: Proposal[] = [
  {
    proposal_id: 'pr-1', project_id: 'p-boreal', project_name: 'Boreal', type: 'guia',
    title: 'Qué hacer si un pago se cobra pero la reserva no se confirma',
    body: '1. Mirar en el panel del banco si el pago está cobrado.\n2. Confirmar la reserva a mano.\n3. Revisar que la dirección de aviso del banco es la nuestra.',
    tags: ['pagos', 'reservas'], proposed_by: 'Hermes · portátil', created_at: '2026-12-17T18:20:00',
    sources: [{ document_id: 'd-a5', project_id: 'p-boreal', project_name: 'Boreal', type: 'episodio', title: 'Fallo del pago con tarjeta en la reserva' }],
  },
  {
    proposal_id: 'pr-2', project_id: 'p-faro', project_name: 'Faro', type: 'hecho',
    title: 'Los teléfonos antiguos tardan más en recibir avisos',
    body: 'En las pruebas con cocina, los dos teléfonos con más de cinco años recibieron el aviso con retraso.',
    tags: ['móvil', 'avisos'], proposed_by: 'Claude Code · Faro', created_at: '2026-12-16T10:05:00',
    sources: [{ document_id: 'd-f4', project_id: 'p-faro', project_name: 'Faro', type: 'episodio', title: 'Pruebas en Android con el equipo de cocina' }],
  },
  {
    proposal_id: 'pr-3', project_id: 'p-boreal', project_name: 'Boreal', type: 'decision',
    title: 'Cobrar 5 € si un cliente no aparece',
    body: 'Propuesta a partir de la reunión con La Tasca. Pendiente de que el equipo lo decida.',
    tags: ['reservas', 'pagos'], proposed_by: 'Hermes · portátil', created_at: '2026-12-18T09:12:00',
    sources: [
      { document_id: 'd-a12', project_id: 'p-boreal', project_name: 'Boreal', type: 'episodio', title: 'Reunión con La Tasca sobre cancelaciones' },
      { document_id: 'd-a5', project_id: 'p-boreal', project_name: 'Boreal', type: 'episodio', title: 'Fallo del pago con tarjeta en la reserva' },
    ],
  },
]

export const REPOSITORIOS: Record<string, string[]> = {
  'p-boreal': ['git@github.com:alba-ruiz/boreal-web.git', 'git@github.com:alba-ruiz/boreal-panel.git'],
  'p-faro': ['git@github.com:alba-ruiz/faro-app.git'],
  'p-brujula': ['https://gitlab.com/carlos-pena/brujula.git'],
}

/** Rastro privado de las sesiones de los agentes de Alba (D16). Cierres (B4): s-1, s-2 y s-5 por su agente;
 *  s-3 y s-6 por inactividad (sin resumen de cierre; ended_at = última actividad); s-4 sigue abierta. */
export const SESIONES: (Omit<AgentSession, 'project_name' | 'episodes'> & { episodios: string[] })[] = [
  {
    session_id: 's-1', key_name: 'Hermes · portátil', client: 'hermes', project_id: 'p-boreal', started_at: '2026-12-18T09:02:00', ended_at: '2026-12-18T09:40:00', end_reason: 'cliente',
    prompts: [
      { at: '2026-12-18T09:02:00', text: 'Repasa lo que hablamos con La Tasca sobre las cancelaciones' },
      { at: '2026-12-18T09:15:00', text: 'Prepara una propuesta de cobrar 5 € si alguien no aparece' },
      { at: '2026-12-18T09:31:00', text: 'Mejor que solo se cobre en reservas de más de 6 personas' },
      { at: '2026-12-18T09:40:00', text: 'Sesión de Hermes cerrada.\n\nÚltima respuesta del agente:\nHe dejado la propuesta en la bandeja de Boreal: cobrar 5 € a quien no aparezca, solo en reservas de más de 6 personas. Queda pendiente que La Tasca confirme si lo avisan en el correo de la reserva o en la web. Si lo confirman, conviene escribir una guía corta para el equipo de sala con qué decir por teléfono y cómo anular el cobro si hubo una causa justificada.' },
    ],
    episodios: ['d-a12'],
  },
  {
    session_id: 's-2', key_name: 'Claude Code · Faro', client: 'claude_code', project_id: 'p-faro', started_at: '2026-12-16T10:00:00', ended_at: '2026-12-16T11:20:00', end_reason: 'cliente',
    prompts: [
      { at: '2026-12-16T10:00:00', text: 'Mira por qué los avisos llegan tarde en Android' },
      { at: '2026-12-16T10:42:00', text: 'Añade la guía para quitar el ahorro de batería' },
      { at: '2026-12-16T11:20:00', text: 'Sesión de Claude Code cerrada (logout).\n\nÚltima respuesta del agente:\nListo. La guía queda en Faro con los pasos para Samsung, Xiaomi y Pixel.' },
    ],
    episodios: ['d-f4', 'd-f12'],
  },
  {
    session_id: 's-3', key_name: 'Hermes · portátil', client: 'hermes', project_id: 'p-personal', started_at: '2026-12-14T19:10:00', ended_at: '2026-12-14T19:10:00', end_reason: 'inactividad',
    prompts: [
      { at: '2026-12-14T19:10:00', text: 'Hazme la revisión semanal' },
    ],
    episodios: ['d-p9'],
  },
  {
    // De un proyecto que Alba ya no ve: el servidor manda project_id y project_name a null y project_lost: true (B3b).
    session_id: 's-5', key_name: 'Hermes · portátil', client: 'hermes', project_id: null, project_lost: true, started_at: '2026-12-13T16:05:00', ended_at: '2026-12-13T16:30:00', end_reason: 'cliente',
    prompts: [
      { at: '2026-12-13T16:05:00', text: 'Resume las notas de la reunión con la cooperativa' },
      { at: '2026-12-13T16:30:00', text: 'Sesión de Hermes cerrada.' },
    ],
    episodios: [],
  },
  {
    // Sin proyecto: el agente trabajó en una carpeta sin repositorio vinculado.
    session_id: 's-6', key_name: 'Claude Code · Faro', client: 'claude_code', project_id: null, project_lost: false, started_at: '2026-12-12T11:00:00', ended_at: '2026-12-12T11:00:00', end_reason: 'inactividad',
    prompts: [
      { at: '2026-12-12T11:00:00', text: 'Explícame qué hace este script de copias' },
    ],
    episodios: [],
  },
  {
    session_id: 's-4', key_name: 'Hermes · portátil', client: 'hermes', project_id: 'p-personal', started_at: '2026-12-11T08:30:00', ended_at: null, end_reason: null,
    prompts: [
      { at: '2026-12-11T08:30:00', text: 'Apunta que la gestoría quiere las facturas antes del día 10' },
    ],
    episodios: ['d-p5'],
  },
]

export const CLAVES: McpKey[] = [
  { key_id: 'k-1', name: 'Hermes · portátil', project_ids: ['p-personal', 'p-boreal', 'p-faro'], permission: 'write', created_at: '2026-11-25', last_used_at: '2026-12-18', revoked_at: null },
  { key_id: 'k-2', name: 'Claude Code · Faro', project_ids: ['p-faro'], permission: 'write', created_at: '2026-12-02', last_used_at: '2026-12-16', revoked_at: null },
  { key_id: 'k-3', name: 'Prueba antigua', project_ids: ['p-boreal'], permission: 'read', created_at: '2026-11-10', last_used_at: '2026-11-12', revoked_at: '2026-11-30' },
]

export const INVITACIONES: Invitation[] = [
  { invitation_id: 'i-1', email: 'eva@ejemplo.es', created_at: '2026-12-17T12:00:00', expires_at: '2026-12-20T12:00:00', status: 'pendiente' },
  { invitation_id: 'i-2', email: 'carlos@ejemplo.es', created_at: '2026-11-20T09:00:00', expires_at: '2026-11-23T09:00:00', status: 'usada' },
  { invitation_id: 'i-3', email: 'fer@ejemplo.es', created_at: '2026-12-01T09:00:00', expires_at: '2026-12-04T09:00:00', status: 'caducada' },
]