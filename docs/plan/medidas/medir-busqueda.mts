// Medida B3: preguntas tipo agente y consultas de 1 y 2 palabras frente a documentos largos, con bge-m3 (Ollama local).
// Coseno de cada consulta con el documento que la responde y con los demás. Uso: npx tsx medir-busqueda.mts <raiz>
const { crearEmbedderOllama, textoParaIndexar } = await import(`${process.argv[2]}/src/dominio/significado.ts`)
const relleno = (tema: string) => ` En el equipo lo hablamos en la reunión del lunes y quedó escrito para que nadie lo repita. ${tema} Si hay dudas, se pregunta en el canal del proyecto antes de seguir. Esta nota se revisa cada trimestre.`.repeat(6)
const DOCS: Record<string, { title: string; tags: string[]; body: string }> = {
  publicar: { title: 'Publicar la web', tags: ['web'], body: 'Antes de publicar se vacía la caché del CDN y se comprueba la portada en el móvil.' + relleno('La publicación se hace desde la rama principal.') },
  viernes: { title: 'No desplegar en viernes', tags: ['despliegue'], body: 'Decidimos no desplegar en viernes ni en víspera de festivo, porque el lunes pasado una caída tardó horas en arreglarse.' + relleno('El despliegue lo lanza quien tenga guardia.') },
  login: { title: 'El test de login fallaba por la zona horaria', tags: ['pruebas'], body: 'El test de login fallaba de madrugada porque comparaba fechas en UTC con fechas locales. Se arregló fijando la zona horaria en la prueba.' + relleno('Las pruebas se lanzan con scripts/check.sh.') },
  copias: { title: 'Copias de la base de datos', tags: ['base de datos'], body: 'La copia de la base de datos se hace cada noche con pg_dump y se guarda siete días. Para restaurarla se usa pg_restore en una base nueva.' + relleno('La contraseña de la base está en el gestor de secretos.') },
  vacaciones: { title: 'Vacaciones del equipo', tags: ['personas'], body: 'Las vacaciones se piden con un mes de antelación en la hoja compartida y las aprueba la responsable del área.' + relleno('En agosto se queda al menos una persona de guardia.') },
  paella: { title: 'Receta de paella', tags: ['comida'], body: 'Arroz, azafrán, caldo de pescado y un buen sofrito. Se deja reposar cinco minutos.' + relleno('La comida de empresa es en diciembre.') },
}
const CONSULTAS: [string, string][] = [
  ['qué hago antes de publicar', 'publicar'],
  ['¿se puede desplegar un viernes?', 'viernes'],
  ['por qué fallaba el test de login', 'login'],
  ['cómo restauro una copia de la base de datos', 'copias'],
  ['cuándo tengo que pedir las vacaciones', 'vacaciones'],
  ['hay alguna norma sobre desplegar antes de un festivo', 'viernes'],
  ['qué pasos sigo para sacar una versión de la web', 'publicar'],
  ['dónde están las copias nocturnas', 'copias'],
  ['caché', 'publicar'],
  ['despliegue', 'viernes'],
  ['zona horaria', 'login'],
  ['pg_restore', 'copias'],
  ['vacaciones', 'vacaciones'],
  ['portada móvil', 'publicar'],
]
const e = crearEmbedderOllama('http://127.0.0.1:11434', 0.64)
const ids = Object.keys(DOCS)
const vd = await e.embed(ids.map((k) => textoParaIndexar(DOCS[k]!)))
const cos = (a: number[], b: number[]) => { let ab = 0, aa = 0, bb = 0; for (let i = 0; i < a.length; i++) { ab += a[i]! * b[i]!; aa += a[i]! ** 2; bb += b[i]! ** 2 } return ab / Math.sqrt(aa * bb) }
console.log(`largo de los documentos (caracteres): ${ids.map((k) => textoParaIndexar(DOCS[k]!).length).join(', ')}`)
console.log('| consulta | documento que responde | coseno | puesto entre 6 | coseno más alto de otro | ≥ 0,64 |')
console.log('|---|---|---|---|---|---|')
let minimo = 1, primeros = 0, sobreUmbral = 0
for (const [q, bueno] of CONSULTAS) {
  const [vq] = await e.embed([q])
  const c = ids.map((k, i) => [k, cos(vq!, vd[i]!)] as const).sort((a, b) => b[1] - a[1])
  minimo = Math.min(minimo, ...c.map((x) => x[1]))
  const puesto = c.findIndex((x) => x[0] === bueno) + 1
  const cb = c.find((x) => x[0] === bueno)![1]
  const otro = c.find((x) => x[0] !== bueno)![1]
  if (puesto === 1) primeros++
  if (cb >= 0.64) sobreUmbral++
  console.log(`| ${q} | ${DOCS[bueno]!.title} | ${cb.toFixed(4)} | ${puesto} | ${otro.toFixed(4)} | ${cb >= 0.64 ? 'sí' : 'no'} |`)
}
console.log(`RESUMEN: ${CONSULTAS.length} consultas; el documento que responde sale primero en ${primeros}; con coseno ≥ 0,64 en ${sobreUmbral}; coseno más bajo de todas las parejas = ${minimo.toFixed(4)}`)
