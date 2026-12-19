// Medida del umbral de parecido de bge-m3 (D9; PLAN-V1 §8). Corpus sintético en español: 30 pares que dicen lo mismo
// con otras palabras y 30 del mismo ámbito que no. Uso: npx tsx scripts/medir-umbral.ts [http://127.0.0.1:11434]
// Imprime una tabla Markdown y el umbral que maximiza F1 (empate: el más alto). Sin datos reales de nadie.
import { pathToFileURL } from 'node:url'
import { crearEmbedderOllama } from '../src/dominio/significado.js'

export const IGUALES: Array<[string, string]> = [
  ['Cómo tramitar un despido', 'Pasos para dar de baja a un empleado'],
  ['Revertir una entrega fallida', 'Deshacer los cambios publicados que dieron error'],
  ['Restaurar la copia de seguridad de ayer', 'Recuperar los datos guardados el día anterior'],
  ['El servidor se cae los lunes por la mañana', 'Los lunes temprano el servicio deja de responder'],
  ['Subir el precio de la suscripción anual', 'Encarecer la cuota que se paga una vez al año'],
  ['No desplegar los viernes', 'Evitar publicar cambios al final de la semana'],
  ['La factura llegó con el IVA mal calculado', 'El impuesto de la factura venía con un error'],
  ['Cambiar la contraseña del correo', 'Poner una clave nueva en la cuenta de email'],
  ['El cliente pide más plazo para pagar', 'El comprador solicita aplazar el pago'],
  ['Contratar a una persona para soporte', 'Incorporar a alguien que atienda las incidencias'],
  ['La base de datos va lenta con muchas consultas', 'Con mucha carga las consultas tardan demasiado'],
  ['Preparar la reunión trimestral con inversores', 'Organizar el encuentro de cada tres meses con los socios que financian'],
  ['Vaciar la caché antes de publicar', 'Borrar los datos temporales antes de sacar la versión'],
  ['El móvil no recibe las notificaciones', 'Los avisos no llegan al teléfono'],
  ['Reducir el gasto en la nube', 'Pagar menos por los servidores alquilados'],
  ['Traducir la web al inglés', 'Tener el sitio también en inglés'],
  ['El informe mensual sale con cifras duplicadas', 'Las cantidades del resumen de cada mes aparecen dos veces'],
  ['Renovar el certificado de seguridad del dominio', 'Actualizar el certificado TLS de la web antes de que caduque'],
  ['Las vacaciones se piden con un mes de antelación', 'Hay que solicitar los días libres treinta días antes'],
  ['Migrar los correos al nuevo proveedor', 'Pasar el email a la otra empresa de correo'],
  ['El instalador falla en Windows', 'La instalación da error en ordenadores con Windows'],
  ['Hacer una copia diaria de la base de datos', 'Guardar cada día un respaldo de los datos'],
  ['El cliente no entiende la factura', 'El comprador no sabe leer el recibo que le mandamos'],
  ['Bajar el tiempo de carga de la página de inicio', 'Que la portada se abra más rápido'],
  ['Prohibir las contraseñas cortas', 'Exigir claves largas a los usuarios'],
  ['El almacén se quedó sin stock de cajas', 'No quedan cajas en el depósito'],
  ['Revisar los contratos antes de firmarlos', 'Leer bien los acuerdos antes de la firma'],
  ['La impresora de la oficina no funciona', 'La máquina de imprimir del despacho está estropeada'],
  ['Responder a los clientes en menos de un día', 'Contestar a quien compra antes de veinticuatro horas'],
  ['Cerrar la contabilidad del año', 'Terminar las cuentas del ejercicio'],
]

export const DISTINTOS: Array<[string, string]> = [
  ['Cómo tramitar un despido', 'Cómo pedir las vacaciones de verano'],
  ['Revertir una entrega fallida', 'Planificar la entrega del mes que viene'],
  ['Restaurar la copia de seguridad de ayer', 'Comprar un disco duro más grande para la oficina'],
  ['El servidor se cae los lunes por la mañana', 'Instalar un servidor nuevo para pruebas'],
  ['Subir el precio de la suscripción anual', 'Ofrecer un mes gratis a los clientes nuevos'],
  ['No desplegar los viernes', 'Celebrar la cena de empresa un viernes'],
  ['La factura llegó con el IVA mal calculado', 'Enviar las facturas por correo postal'],
  ['Cambiar la contraseña del correo', 'Crear una firma nueva para los correos'],
  ['El cliente pide más plazo para pagar', 'El cliente quiere más funciones en la aplicación'],
  ['Contratar a una persona para soporte', 'Despedir al proveedor de limpieza'],
  ['La base de datos va lenta con muchas consultas', 'Diseñar las tablas de la base de datos nueva'],
  ['Preparar la reunión trimestral con inversores', 'Preparar la presentación para un congreso'],
  ['Vaciar la caché antes de publicar', 'Publicar una entrada en el blog de la empresa'],
  ['El móvil no recibe las notificaciones', 'Comprar móviles de empresa para el equipo'],
  ['Reducir el gasto en la nube', 'Guardar las fotos del equipo en la nube'],
  ['Traducir la web al inglés', 'Contratar un curso de inglés para el equipo'],
  ['El informe mensual sale con cifras duplicadas', 'Enviar el informe mensual al consejo'],
  ['Renovar el certificado de seguridad del dominio', 'Comprar un dominio nuevo para la marca'],
  ['Las vacaciones se piden con un mes de antelación', 'El calendario de festivos de la ciudad'],
  ['Migrar los correos al nuevo proveedor', 'Negociar el precio con el proveedor de papel'],
  ['El instalador falla en Windows', 'Comprar licencias de Windows para la oficina'],
  ['Hacer una copia diaria de la base de datos', 'Borrar los datos de clientes que se dieron de baja'],
  ['El cliente no entiende la factura', 'El cliente recomienda la empresa a un amigo'],
  ['Bajar el tiempo de carga de la página de inicio', 'Cambiar el logotipo de la página de inicio'],
  ['Prohibir las contraseñas cortas', 'Prohibir fumar en la terraza'],
  ['El almacén se quedó sin stock de cajas', 'Pintar las paredes del almacén'],
  ['Revisar los contratos antes de firmarlos', 'Firmar el contrato de alquiler de la oficina'],
  ['La impresora de la oficina no funciona', 'Cambiar los muebles de la oficina'],
  ['Responder a los clientes en menos de un día', 'Hacer una encuesta de satisfacción a los clientes'],
  ['Cerrar la contabilidad del año', 'Abrir una cuenta en otro banco'],
]

export interface Par {
  coseno: number
  igual: boolean
}

/** Umbral que maximiza F1 entre los cosenos medidos (un par cuenta como «parecido» si coseno ≥ umbral). Empate: el más alto. */
export function elegirUmbral(pares: Par[]): { umbral: number; f1: number; precision: number; recall: number } {
  let mejor = { umbral: 1, f1: -1, precision: 0, recall: 0 }
  for (const candidato of [...new Set(pares.map((p) => p.coseno))].sort((a, b) => a - b)) {
    const vp = pares.filter((p) => p.igual && p.coseno >= candidato).length
    const fp = pares.filter((p) => !p.igual && p.coseno >= candidato).length
    const fn = pares.filter((p) => p.igual && p.coseno < candidato).length
    const precision = vp + fp === 0 ? 0 : vp / (vp + fp)
    const recall = vp + fn === 0 ? 0 : vp / (vp + fn)
    const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall)
    if (f1 >= mejor.f1) mejor = { umbral: candidato, f1, precision, recall }
  }
  return mejor
}

export function coseno(a: number[], b: number[]): number {
  let ab = 0
  let aa = 0
  let bb = 0
  for (let i = 0; i < a.length; i++) {
    ab += (a[i] as number) * (b[i] as number)
    aa += (a[i] as number) ** 2
    bb += (b[i] as number) ** 2
  }
  return ab / Math.sqrt(aa * bb)
}

async function medir(url: string): Promise<void> {
  const embedder = crearEmbedderOllama(url, 0)
  const filas: Array<Par & { a: string; b: string }> = []
  for (const [lista, igual] of [[IGUALES, true], [DISTINTOS, false]] as const) {
    for (const [a, b] of lista) {
      const [va, vb] = await embedder.embed([a, b])
      filas.push({ a, b, igual, coseno: coseno(va as number[], vb as number[]) })
    }
  }
  const r = elegirUmbral(filas)
  console.log('| # | Par | Dicen lo mismo | Coseno |')
  console.log('|---|---|---|---|')
  filas.forEach((f, i) => console.log(`| ${i + 1} | «${f.a}» / «${f.b}» | ${f.igual ? 'sí' : 'no'} | ${f.coseno.toFixed(4)} |`))
  console.log(`\nUMBRAL ${r.umbral.toFixed(4)} · F1 ${r.f1.toFixed(3)} · precisión ${r.precision.toFixed(3)} · exhaustividad ${r.recall.toFixed(3)}`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await medir(process.argv[2] ?? 'http://127.0.0.1:11434')
