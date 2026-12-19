// Medida B4 del suelo de significado: bge-m3:567m real (Ollama local) en PGlite con pgvector, por el camino de verdad
// (crearDocumento → indexarPendientes → coseno de pgvector; «palabras» con buscar() sin la lista «significado»).
// Corpus de busqueda.md (B3) + la sonda de la revisión B3 + 3 documentos largos (unos 8.000 caracteres) y consultas
// relacionadas (frases y de 1 y 2 palabras) y sin relación. Solo lee Ollama; la base es PGlite en memoria.
// Uso, desde la raíz del repositorio: npx tsx docs/plan/medidas/medir-suelo.mts "$(pwd)"
const R = process.argv[2]
const { crearPglite, desdePglite } = await import(`${R}/src/bd/conexion.ts`)
const { aplicarMigraciones } = await import(`${R}/src/bd/migraciones.ts`)
const { crearDocumento } = await import(`${R}/src/dominio/documentos.ts`)
const { buscar } = await import(`${R}/src/dominio/busqueda.ts`)
const { crearEmbedderOllama, indexarPendientes, MODELO_BGE_M3, UMBRAL_BGE_M3 } = await import(`${R}/src/dominio/significado.ts`)
const T0 = new Date('2026-12-01T09:00:00.000Z')
const alba = { user_id: 'alba', role: 'member', scope: null, key_permission: null, key_id: null }
const db = desdePglite(await crearPglite())
await aplicarMigraciones(db, T0)
await db.query("INSERT INTO users (id, email, display_name, password_hash, role, created_at) VALUES ('alba', 'alba@e.es', 'Alba', 'x', 'member', $1)", [T0])
await db.query("INSERT INTO projects (id, name, kind, owner_id, created_at) VALUES ('atlas', 'Atlas', 'project', 'alba', $1)", [T0])

const relleno = (tema: string) => ` En el equipo lo hablamos en la reunión del lunes y quedó escrito para que nadie lo repita. ${tema} Si hay dudas, se pregunta en el canal del proyecto antes de seguir. Esta nota se revisa cada trimestre.`.repeat(6)
const rellenoSonda = ' Lo revisamos en la reunión del equipo y quedó escrito para que nadie lo repita. '.repeat(20)
const largo = (partes: string[]) => partes.join('\n\n').repeat(10).slice(0, 7990)
const DOCS: Record<string, { title: string; tags: string[]; body: string }> = {
  // busqueda.md (B3): unos 1.500 caracteres
  publicar: { title: 'Publicar la web', tags: ['web'], body: 'Antes de publicar se vacía la caché del CDN y se comprueba la portada en el móvil.' + relleno('La publicación se hace desde la rama principal.') },
  viernes: { title: 'No desplegar en viernes', tags: ['despliegue'], body: 'Decidimos no desplegar en viernes ni en víspera de festivo, porque el lunes pasado una caída tardó horas en arreglarse.' + relleno('El despliegue lo lanza quien tenga guardia.') },
  login: { title: 'El test de login fallaba por la zona horaria', tags: ['pruebas'], body: 'El test de login fallaba de madrugada porque comparaba fechas en UTC con fechas locales. Se arregló fijando la zona horaria en la prueba.' + relleno('Las pruebas se lanzan con scripts/check.sh.') },
  copias: { title: 'Copias de la base de datos', tags: ['base de datos'], body: 'La copia de la base de datos se hace cada noche con pg_dump y se guarda siete días. Para restaurarla se usa pg_restore en una base nueva.' + relleno('La contraseña de la base está en el gestor de secretos.') },
  vacaciones: { title: 'Vacaciones del equipo', tags: ['personas'], body: 'Las vacaciones se piden con un mes de antelación en la hoja compartida y las aprueba la responsable del área.' + relleno('En agosto se queda al menos una persona de guardia.') },
  paella: { title: 'Receta de paella', tags: ['comida'], body: 'Arroz, azafrán, caldo de pescado y un buen sofrito. Se deja reposar cinco minutos.' + relleno('La comida de empresa es en diciembre.') },
  // sonda de la revisión B3 (fijados sin relación y notas de ruido)
  objetivo: { title: 'Publicación de la web', tags: [], body: 'Antes de publicar se vacía la caché del CDN y se comprueba la portada.' + rellenoSonda },
  horario: { title: 'Horario de la oficina', tags: [], body: 'La oficina abre de 9 a 18 y los viernes hasta las 15.' + rellenoSonda },
  nominas: { title: 'Proveedor de nóminas', tags: [], body: 'Las nóminas las lleva la gestoría Pérez desde enero.' + rellenoSonda },
  formulario: { title: 'Cómo pedir vacaciones', tags: [], body: 'Las vacaciones se piden en el formulario con dos semanas de antelación.' + rellenoSonda },
  ruido1: { title: 'Nota de proyecto 1', tags: [], body: 'El proyecto 1 usa la base de datos 1 y el proyecto sigue en marcha.' + rellenoSonda },
  ruido2: { title: 'Nota de proyecto 2', tags: [], body: 'El proyecto 2 usa la base de datos 2 y el proyecto sigue en marcha.' + rellenoSonda },
  // documentos largos nuevos (B4): el dato buscado va en medio de mucho texto de otros temas
  incorporacion: {
    title: 'Manual de incorporación',
    tags: ['personas', 'accesos'],
    body: largo([
      'El primer día te recibe tu responsable a las nueve y te enseña la oficina, la sala de reuniones y la cocina.',
      'El portátil lo prepara el equipo de sistemas con el disco cifrado; no instales programas sin preguntar.',
      'Para trabajar desde casa hay que conectarse a la VPN con WireGuard: el perfil lo envía sistemas por correo y caduca a los seis meses.',
      'Las cuentas de correo, del calendario y del gestor de tareas se crean antes de que llegues.',
      'Los gastos de viaje se adelantan con la tarjeta de empresa y se justifican con la foto del tique.',
      'Hay fruta los lunes y café de máquina todo el día; la comida de los viernes la paga la empresa.',
      'La formación obligatoria de seguridad se hace el primer mes, en línea, y dura dos horas.',
      'Si te pones enfermo, avisa a tu responsable antes de las diez y sube el parte a la carpeta de personas.',
      'El aparcamiento de bicicletas está en el sótano y las taquillas se piden en recepción.',
      'Las contraseñas se guardan en el gestor de la empresa y se cambian si alguien las ve.',
      'Los jueves por la tarde hay una charla interna; grabarla depende de quien la da.',
      'El material de oficina se pide con el formulario de compras y llega en una semana.',
    ]),
  },
  acta: {
    title: 'Acta de la reunión trimestral de tecnología',
    tags: ['actas'],
    body: largo([
      'Asisten las responsables de producto, de sistemas y de datos, y dos personas del equipo de la web.',
      'Se repasa el presupuesto del trimestre: se gastó menos de lo previsto en servidores y más en licencias.',
      'Se decide migrar la base de datos a PostgreSQL 16 en marzo, con una semana de pruebas en el entorno de ensayo.',
      'El proveedor de correo cambia en abril; hasta entonces no se crean listas nuevas.',
      'Se aprueba contratar a dos personas para el equipo de datos y una para soporte.',
      'El servidor viejo de la intranet se apaga en junio, después de copiar sus documentos.',
      'Queda pendiente decidir si se renueva el contrato de la impresora del segundo piso.',
      'La próxima reunión será el primer martes del trimestre siguiente.',
      'Se presenta el informe de incidencias: tres caídas cortas y ninguna pérdida de datos.',
      'El equipo de la web enseña la nueva portada y se acuerda probarla con diez clientes.',
      'Se pide a sistemas un inventario de licencias antes de la próxima reunión.',
      'Se comenta la encuesta interna: piden más formación y menos reuniones.',
    ]),
  },
  estilo: {
    title: 'Guía de estilo del código',
    tags: ['código'],
    body: largo([
      'El código se escribe con sangría de dos espacios, nunca con tabuladores, y líneas de 140 caracteres como mucho.',
      'Los nombres de funciones y variables van en español, sin abreviaturas que no se entiendan fuera del equipo.',
      'Cada cambio lleva sus pruebas con vitest y pasa scripts/check.sh antes de pedir revisión.',
      'La revisión de código es obligatoria: nadie fusiona su propio cambio.',
      'Los commits son pequeños y dicen en una frase qué cambia y por qué.',
      'Los errores se devuelven con un código corto y un texto en llano para quien hace la acción.',
      'No se dejan comentarios de código muerto; lo que no se usa se borra.',
      'Las dependencias nuevas se hablan antes en el canal del equipo.',
      'Los textos de la pantalla salen de un solo archivo para que se puedan revisar juntos.',
      'Las consultas a la base de datos van con parámetros, nunca pegando texto.',
      'Los registros no llevan datos personales ni claves.',
      'Cada módulo tiene un comentario arriba que dice para qué sirve.',
    ]),
  },
}
type Tipo = 'frase' | 'corta' | 'sin palabras' | 'sin relación'
const CONSULTAS: [string, string[] | null, Tipo][] = [
  ['qué hago antes de publicar', ['publicar', 'objetivo'], 'frase'],
  ['¿se puede desplegar un viernes?', ['viernes'], 'frase'],
  ['por qué fallaba el test de login', ['login'], 'frase'],
  ['cómo restauro una copia de la base de datos', ['copias'], 'frase'],
  ['cuándo tengo que pedir las vacaciones', ['vacaciones', 'formulario'], 'frase'],
  ['hay alguna norma sobre desplegar antes de un festivo', ['viernes'], 'frase'],
  ['qué pasos sigo para sacar una versión de la web', ['publicar', 'objetivo'], 'frase'],
  ['dónde están las copias nocturnas', ['copias'], 'frase'],
  ['cómo me conecto desde casa', ['incorporacion'], 'frase'],
  ['a qué versión de PostgreSQL migramos', ['acta'], 'frase'],
  ['uso tabuladores o espacios para sangrar', ['estilo'], 'frase'],
  ['quién lleva las nóminas', ['nominas'], 'frase'],
  ['a qué hora cierra la oficina el viernes', ['horario'], 'frase'],
  ['caché', ['publicar', 'objetivo'], 'corta'],
  ['despliegue', ['viernes'], 'corta'],
  ['zona horaria', ['login'], 'corta'],
  ['pg_restore', ['copias'], 'corta'],
  ['vacaciones', ['vacaciones', 'formulario'], 'corta'],
  ['portada móvil', ['publicar', 'objetivo'], 'corta'],
  ['VPN', ['incorporacion'], 'corta'],
  ['WireGuard', ['incorporacion'], 'corta'],
  ['PostgreSQL 16', ['acta'], 'corta'],
  ['tabuladores', ['estilo'], 'corta'],
  ['nóminas', ['nominas'], 'corta'],
  ['gestoría', ['nominas'], 'corta'],
  ['respaldo nocturno', ['copias'], 'sin palabras'],
  ['sueldo', ['nominas'], 'sin palabras'],
  ['salario de este mes', ['nominas'], 'sin palabras'],
  ['indentación', ['estilo'], 'sin palabras'],
  ['días libres en verano', ['vacaciones', 'formulario'], 'sin palabras'],
  ['lanzar a producción el fin de semana', ['viernes'], 'sin palabras'],
  ['recuperar lo que se borró', ['copias'], 'sin palabras'],
  ['entrar en la red interna desde fuera', ['incorporacion'], 'sin palabras'],
  ['cuándo abrimos por la mañana', ['horario'], 'sin palabras'],
  ['cambio de motor de bases relacionales', ['acta'], 'sin palabras'],
  ['fallo de autenticación de madrugada', ['login'], 'sin palabras'],
  ['vaciar la memoria intermedia', ['publicar', 'objetivo'], 'sin palabras'],
  ['zanahoria morada', null, 'sin relación'],
  ['el partido de fútbol del domingo', null, 'sin relación'],
  ['cuántas patas tiene una araña', null, 'sin relación'],
  ['la capital de Mongolia', null, 'sin relación'],
  ['los anillos de Saturno', null, 'sin relación'],
  ['mi gato duerme todo el día', null, 'sin relación'],
  ['precio de un billete de avión a Tokio', null, 'sin relación'],
  ['cómo se juega al ajedrez', null, 'sin relación'],
  // «reparar el pinchazo de una bicicleta» se quitó de aquí: el manual habla del aparcamiento de bicicletas (coseno 0,4668 y
  // encaja por palabras), así que no es una consulta sin relación con el corpus.
  ['cómo se afina una guitarra', null, 'sin relación'],
  ['dinosaurios del Jurásico', null, 'sin relación'],
  ['poesía medieval', null, 'sin relación'],
  ['pescar truchas en el río', null, 'sin relación'],
  ['jirafa', null, 'sin relación'],
  ['tango', null, 'sin relación'],
  ['volcán', null, 'sin relación'],
  ['zanahoria', null, 'sin relación'],
  ['Saturno', null, 'sin relación'],
  ['ajedrez', null, 'sin relación'],
]
// CORTOS=1: los mismos documentos con solo su título y su primera frase (como un episodio o una nota corta).
const corto = (d: { title: string; tags: string[]; body: string }) => ({ ...d, body: (d.body.split(/(?<=\.)\s/)[0] ?? d.body).trim() })
const ids: Record<string, string> = {}
for (const [k, d] of Object.entries(DOCS)) ids[k] = (await crearDocumento(db, alba, T0, { project_id: 'atlas', type: 'nota', ...(process.env.CORTOS === '1' ? corto(d) : d) })).document_id
const nombre = Object.fromEntries(Object.entries(ids).map(([k, v]) => [v, k]))
const e = crearEmbedderOllama('http://127.0.0.1:11434', UMBRAL_BGE_M3)
console.log(`modelo ${MODELO_BGE_M3} · ${Object.keys(DOCS).length} documentos${process.env.CORTOS === '1' ? ' cortos (título y primera frase)' : ''} · indexados ${await indexarPendientes(db, e)}`)
const largos = (await db.query('SELECT length(body) AS n FROM documents') as { n: number }[]).map((r) => Number(r.n))
console.log(`largo del cuerpo (caracteres): mínimo ${Math.min(...largos)}, máximo ${Math.max(...largos)}`)
console.log('| consulta | tipo | responde | coseno | puesto | los 3 más cercanos | por palabras |')
console.log('|---|---|---|---|---|---|---|')
const buenas: { q: string; c: number; palabras: boolean; tipo: Tipo; mejor: number }[] = []
const ajenas: { q: string; c: number; doc: string; tipo: Tipo }[] = []
const LARGOS = ['incorporacion', 'acta', 'estilo']
const SUELO = 0.415
const MARGEN = 0.05
const regla: string[] = []
for (const [q, bueno, tipo] of CONSULTAS) {
  // Con CORTOS=1, el dato de los documentos largos ya no está en su primera frase: esas consultas no se miden.
  if (process.env.CORTOS === '1' && bueno?.every((b) => LARGOS.includes(b))) continue
  const [v] = await e.embed([q])
  const filas = ((await db.query(`SELECT id, 1 - (embedding <=> $1::vector) AS c FROM documents ORDER BY c DESC, id`, [`[${v.join(',')}]`])) as { id: string; c: number }[]).map((f) => ({ k: nombre[f.id]!, c: Number(f.c) }))
  const porPalabras = (await buscar(db, alba, T0, { q, limit: 50 })).results.map((r: { document: { document_id: string } }) => nombre[r.document.document_id])
  const top = filas.slice(0, 3).map((f) => `${f.k} ${f.c.toFixed(4)}`).join(', ')
  if (bueno) {
    const puesto = filas.findIndex((f) => bueno.includes(f.k)) + 1
    const c = filas[puesto - 1]!.c
    const palabras = bueno.some((b) => porPalabras.includes(b))
    buenas.push({ q, c, palabras, tipo, mejor: filas[0]!.c })
    if (c < Math.max(SUELO, filas[0]!.c - MARGEN) && !palabras) regla.push(`pierde «${q}» (${c.toFixed(4)})`)
    console.log(`| ${q} | ${tipo} | ${bueno.join(' o ')} | ${c.toFixed(4)} | ${puesto} | ${top} | ${palabras ? 'sí' : 'no'} |`)
  } else {
    ajenas.push({ q, c: filas[0]!.c, doc: filas[0]!.k, tipo })
    if (filas[0]!.c >= SUELO) regla.push(`deja pasar «${q}» (${filas[0]!.c.toFixed(4)})`)
    console.log(`| ${q} | ${tipo} | — | — | — | ${top} | ${porPalabras.length ? porPalabras.join(' ') : 'nada'} |`)
  }
}
const minBuena = Math.min(...buenas.map((b) => b.c))
const sinPal = buenas.filter((b) => !b.palabras)
const maxAjena = Math.max(...ajenas.map((a) => a.c))
console.log(`RESUMEN: ${buenas.length} consultas con respuesta (${buenas.filter((b) => b.tipo === 'corta').length} de 1 y 2 palabras, ${sinPal.length} sin ninguna palabra del documento) y ${ajenas.length} sin relación`)
console.log(`  coseno más bajo del documento que responde: ${minBuena.toFixed(4)} (${buenas.find((b) => b.c === minBuena)!.q})`)
if (sinPal.length) { const m = Math.min(...sinPal.map((b) => b.c)); console.log(`  ídem, entre las que no encajan por palabras: ${m.toFixed(4)} (${sinPal.find((b) => b.c === m)!.q})`) }
console.log(`  coseno más alto de una consulta sin relación: ${maxAjena.toFixed(4)} (${ajenas.find((a) => a.c === maxAjena)!.q} → ${ajenas.find((a) => a.c === maxAjena)!.doc})`)
console.log(`  mayor distancia del que responde al mejor: ${Math.max(...buenas.map((b) => b.mejor - b.c)).toFixed(4)}`)
console.log(`  REGLA coseno ≥ ${SUELO} y ≥ mejor − ${MARGEN}: ${regla.length ? regla.join('; ') : 'no pierde ninguna buena (sin palabras) y no deja pasar ninguna sin relación'}`)
for (const s of [0.4, 0.41, 0.415, 0.42, 0.44, 0.45, 0.46, 0.48, 0.5]) {
  const pierde = buenas.filter((b) => b.c < s)
  const pierdeDeVerdad = pierde.filter((b) => !b.palabras)
  const cuelan = ajenas.filter((a) => a.c >= s)
  console.log(`  suelo ${s.toFixed(3)}: buenas bajo el suelo ${pierde.length} (sin palabras que las salven ${pierdeDeVerdad.length}${pierdeDeVerdad.length ? ': ' + pierdeDeVerdad.map((b) => b.q).join(', ') : ''}) · sin relación que pasan ${cuelan.length}${cuelan.length ? ' (' + cuelan.map((a) => a.q).join(', ') + ')' : ''}`)
}
await db.close()
