# Medida del umbral de parecido de bge-m3 (ficha F15)

- **Qué se mide:** el coseno mínimo a partir del cual dos textos «dicen lo mismo con otras palabras» para bge-m3. Es `similarityThreshold` del embedder de Ollama: lo usan la lista «significado» de la búsqueda (D9) y la señal «Dicen algo parecido con otras palabras» de las sugerencias (PLAN-V1 §8 y §9).
- **Cómo:** `npx tsx scripts/medir-umbral.ts http://127.0.0.1:11434` (ficha F15). El corpus va escrito en el propio script: 60 pares **sintéticos** en español, sin datos de nadie. 30 dicen lo mismo con otras palabras y 30 son del mismo ámbito pero no dicen lo mismo. Se calcula el coseno de cada par con bge-m3 y se elige el umbral que maximiza F1 sobre los 60; si empatan, el más alto (regla de PLAN-V1 §8).
- **Dónde:** Ollama 0.40.21 local (`{"version":"0.40.21"}` en `/api/version`), modelo `bge-m3`, el 2026-12-18. Gratis y sin red.

## Resultado

```text
UMBRAL 0.6405 · F1 0.879 · precisión 0.806 · exhaustividad 0.967
```

- **Umbral elegido: 0,64.** El medido es 0,6405. Entre el par «no» más alto por debajo (n.º 57, 0,6335) y el «sí» más bajo por encima (n.º 2, 0,6405) no hay ningún otro par, así que redondear a 0,64 no cambia ninguna clasificación del corpus. Está en `UMBRAL_BGE_M3` de `src/dominio/significado.ts` y lo usa `src/servidor.ts`.
- **Motivo:** es el punto de mejor F1 (0,879). Deja pasar 29 de los 30 pares que dicen lo mismo (exhaustividad 0,967) a cambio de 7 pares del mismo ámbito que no dicen lo mismo (precisión 0,806). En el producto esto es aceptable: el significado solo **sugiere** o **ordena**; nunca crea enlaces ni oculta nada, y la persona decide (PETICION 9, D9).
- **Dato de partida de SONDAS:** «despido» frente a «baja de un empleado» daba 0,693, por encima del umbral, como debe.

### Fallos con 0,64
Falsos positivos (no dicen lo mismo y pasan):
- «Revertir una entrega fallida» / «Planificar la entrega del mes que viene» → 0.6467
- «No desplegar los viernes» / «Celebrar la cena de empresa un viernes» → 0.6634
- «Cambiar la contraseña del correo» / «Crear una firma nueva para los correos» → 0.7372
- «El cliente pide más plazo para pagar» / «El cliente quiere más funciones en la aplicación» → 0.7706
- «Preparar la reunión trimestral con inversores» / «Preparar la presentación para un congreso» → 0.6722
- «Renovar el certificado de seguridad del dominio» / «Comprar un dominio nuevo para la marca» → 0.6909
- «Bajar el tiempo de carga de la página de inicio» / «Cambiar el logotipo de la página de inicio» → 0.7048

Falso negativo (dice lo mismo y no pasa):
- «Responder a los clientes en menos de un día» / «Contestar a quien compra antes de veinticuatro horas» → 0.6049

## Tabla completa (salida literal del script)

| # | Par | Dicen lo mismo | Coseno |
| 1 | «Cómo tramitar un despido» / «Pasos para dar de baja a un empleado» | sí | 0.7835 |
| 2 | «Revertir una entrega fallida» / «Deshacer los cambios publicados que dieron error» | sí | 0.6405 |
| 3 | «Restaurar la copia de seguridad de ayer» / «Recuperar los datos guardados el día anterior» | sí | 0.8214 |
| 4 | «El servidor se cae los lunes por la mañana» / «Los lunes temprano el servicio deja de responder» | sí | 0.7953 |
| 5 | «Subir el precio de la suscripción anual» / «Encarecer la cuota que se paga una vez al año» | sí | 0.7902 |
| 6 | «No desplegar los viernes» / «Evitar publicar cambios al final de la semana» | sí | 0.6865 |
| 7 | «La factura llegó con el IVA mal calculado» / «El impuesto de la factura venía con un error» | sí | 0.8587 |
| 8 | «Cambiar la contraseña del correo» / «Poner una clave nueva en la cuenta de email» | sí | 0.8529 |
| 9 | «El cliente pide más plazo para pagar» / «El comprador solicita aplazar el pago» | sí | 0.8460 |
| 10 | «Contratar a una persona para soporte» / «Incorporar a alguien que atienda las incidencias» | sí | 0.7156 |
| 11 | «La base de datos va lenta con muchas consultas» / «Con mucha carga las consultas tardan demasiado» | sí | 0.7493 |
| 12 | «Preparar la reunión trimestral con inversores» / «Organizar el encuentro de cada tres meses con los socios que financian» | sí | 0.6786 |
| 13 | «Vaciar la caché antes de publicar» / «Borrar los datos temporales antes de sacar la versión» | sí | 0.6924 |
| 14 | «El móvil no recibe las notificaciones» / «Los avisos no llegan al teléfono» | sí | 0.8624 |
| 15 | «Reducir el gasto en la nube» / «Pagar menos por los servidores alquilados» | sí | 0.6604 |
| 16 | «Traducir la web al inglés» / «Tener el sitio también en inglés» | sí | 0.8349 |
| 17 | «El informe mensual sale con cifras duplicadas» / «Las cantidades del resumen de cada mes aparecen dos veces» | sí | 0.7679 |
| 18 | «Renovar el certificado de seguridad del dominio» / «Actualizar el certificado TLS de la web antes de que caduque» | sí | 0.7659 |
| 19 | «Las vacaciones se piden con un mes de antelación» / «Hay que solicitar los días libres treinta días antes» | sí | 0.7298 |
| 20 | «Migrar los correos al nuevo proveedor» / «Pasar el email a la otra empresa de correo» | sí | 0.8077 |
| 21 | «El instalador falla en Windows» / «La instalación da error en ordenadores con Windows» | sí | 0.8386 |
| 22 | «Hacer una copia diaria de la base de datos» / «Guardar cada día un respaldo de los datos» | sí | 0.8390 |
| 23 | «El cliente no entiende la factura» / «El comprador no sabe leer el recibo que le mandamos» | sí | 0.8303 |
| 24 | «Bajar el tiempo de carga de la página de inicio» / «Que la portada se abra más rápido» | sí | 0.6503 |
| 25 | «Prohibir las contraseñas cortas» / «Exigir claves largas a los usuarios» | sí | 0.7844 |
| 26 | «El almacén se quedó sin stock de cajas» / «No quedan cajas en el depósito» | sí | 0.7753 |
| 27 | «Revisar los contratos antes de firmarlos» / «Leer bien los acuerdos antes de la firma» | sí | 0.8529 |
| 28 | «La impresora de la oficina no funciona» / «La máquina de imprimir del despacho está estropeada» | sí | 0.8251 |
| 29 | «Responder a los clientes en menos de un día» / «Contestar a quien compra antes de veinticuatro horas» | sí | 0.6049 |
| 30 | «Cerrar la contabilidad del año» / «Terminar las cuentas del ejercicio» | sí | 0.7527 |
| 31 | «Cómo tramitar un despido» / «Cómo pedir las vacaciones de verano» | no | 0.5519 |
| 32 | «Revertir una entrega fallida» / «Planificar la entrega del mes que viene» | no | 0.6467 |
| 33 | «Restaurar la copia de seguridad de ayer» / «Comprar un disco duro más grande para la oficina» | no | 0.4873 |
| 34 | «El servidor se cae los lunes por la mañana» / «Instalar un servidor nuevo para pruebas» | no | 0.5423 |
| 35 | «Subir el precio de la suscripción anual» / «Ofrecer un mes gratis a los clientes nuevos» | no | 0.5675 |
| 36 | «No desplegar los viernes» / «Celebrar la cena de empresa un viernes» | no | 0.6634 |
| 37 | «La factura llegó con el IVA mal calculado» / «Enviar las facturas por correo postal» | no | 0.5969 |
| 38 | «Cambiar la contraseña del correo» / «Crear una firma nueva para los correos» | no | 0.7372 |
| 39 | «El cliente pide más plazo para pagar» / «El cliente quiere más funciones en la aplicación» | no | 0.7706 |
| 40 | «Contratar a una persona para soporte» / «Despedir al proveedor de limpieza» | no | 0.5874 |
| 41 | «La base de datos va lenta con muchas consultas» / «Diseñar las tablas de la base de datos nueva» | no | 0.5540 |
| 42 | «Preparar la reunión trimestral con inversores» / «Preparar la presentación para un congreso» | no | 0.6722 |
| 43 | «Vaciar la caché antes de publicar» / «Publicar una entrada en el blog de la empresa» | no | 0.5469 |
| 44 | «El móvil no recibe las notificaciones» / «Comprar móviles de empresa para el equipo» | no | 0.5138 |
| 45 | «Reducir el gasto en la nube» / «Guardar las fotos del equipo en la nube» | no | 0.6046 |
| 46 | «Traducir la web al inglés» / «Contratar un curso de inglés para el equipo» | no | 0.5995 |
| 47 | «El informe mensual sale con cifras duplicadas» / «Enviar el informe mensual al consejo» | no | 0.5810 |
| 48 | «Renovar el certificado de seguridad del dominio» / «Comprar un dominio nuevo para la marca» | no | 0.6909 |
| 49 | «Las vacaciones se piden con un mes de antelación» / «El calendario de festivos de la ciudad» | no | 0.3308 |
| 50 | «Migrar los correos al nuevo proveedor» / «Negociar el precio con el proveedor de papel» | no | 0.5669 |
| 51 | «El instalador falla en Windows» / «Comprar licencias de Windows para la oficina» | no | 0.5484 |
| 52 | «Hacer una copia diaria de la base de datos» / «Borrar los datos de clientes que se dieron de baja» | no | 0.5956 |
| 53 | «El cliente no entiende la factura» / «El cliente recomienda la empresa a un amigo» | no | 0.5599 |
| 54 | «Bajar el tiempo de carga de la página de inicio» / «Cambiar el logotipo de la página de inicio» | no | 0.7048 |
| 55 | «Prohibir las contraseñas cortas» / «Prohibir fumar en la terraza» | no | 0.5468 |
| 56 | «El almacén se quedó sin stock de cajas» / «Pintar las paredes del almacén» | no | 0.6045 |
| 57 | «Revisar los contratos antes de firmarlos» / «Firmar el contrato de alquiler de la oficina» | no | 0.6335 |
| 58 | «La impresora de la oficina no funciona» / «Cambiar los muebles de la oficina» | no | 0.6140 |
| 59 | «Responder a los clientes en menos de un día» / «Hacer una encuesta de satisfacción a los clientes» | no | 0.6290 |
| 60 | «Cerrar la contabilidad del año» / «Abrir una cuenta en otro banco» | no | 0.5395 |

## Cuándo se vuelve a medir
Si cambia el modelo (otro nombre o versión de bge-m3) o el corpus del script. Se lanza la misma orden y se cambia `UMBRAL_BGE_M3` y la prueba `tests/unidad/umbral.test.ts` en una ficha nueva.
