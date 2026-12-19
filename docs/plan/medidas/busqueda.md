# Medida de la búsqueda por significado (ronda B3)

18-12-2026. bge-m3 en el Ollama local del Mac (`bge-m3:latest`; en el registro de Ollama tiene la misma configuración y la misma capa de modelo que `bge-m3:567m`: `sha256:0c4c9c2a…` y `sha256:daec91ffb5dd…`). Guion: `docs/plan/medidas/medir-busqueda.mts` (`npx tsx docs/plan/medidas/medir-busqueda.mts "$(pwd)"` desde la raíz del worktree con F29 aplicada; solo lee Ollama, no escribe nada).

## Qué se mide
Seis documentos de unos 1.500 caracteres (el texto que se indexa: título, etiquetas y cuerpo, `textoParaIndexar`) y 14 consultas: 8 preguntas como las hace un agente y 6 de una o dos palabras. Para cada consulta, el coseno con el documento que la responde, su puesto entre los seis y el coseno más alto de los demás.

## Resultado (salida literal)
```text
largo de los documentos (caracteres): 1560, 1588, 1624, 1684, 1622, 1504
| consulta | documento que responde | coseno | puesto entre 6 | coseno más alto de otro | ≥ 0,64 |
|---|---|---|---|---|---|
| qué hago antes de publicar | Publicar la web | 0.6032 | 1 | 0.4404 | no |
| ¿se puede desplegar un viernes? | No desplegar en viernes | 0.7167 | 1 | 0.4019 | sí |
| por qué fallaba el test de login | El test de login fallaba por la zona horaria | 0.7150 | 1 | 0.4077 | sí |
| cómo restauro una copia de la base de datos | Copias de la base de datos | 0.6905 | 1 | 0.4139 | sí |
| cuándo tengo que pedir las vacaciones | Vacaciones del equipo | 0.6483 | 1 | 0.5259 | sí |
| hay alguna norma sobre desplegar antes de un festivo | No desplegar en viernes | 0.5858 | 1 | 0.4237 | no |
| qué pasos sigo para sacar una versión de la web | Publicar la web | 0.5661 | 1 | 0.4909 | no |
| dónde están las copias nocturnas | Copias de la base de datos | 0.4642 | 1 | 0.3520 | no |
| caché | Publicar la web | 0.4084 | 1 | 0.3829 | no |
| despliegue | No desplegar en viernes | 0.4993 | 1 | 0.3393 | no |
| zona horaria | El test de login fallaba por la zona horaria | 0.6004 | 1 | 0.4050 | no |
| pg_restore | Copias de la base de datos | 0.5441 | 1 | 0.3924 | no |
| vacaciones | Vacaciones del equipo | 0.5862 | 1 | 0.4075 | no |
| portada móvil | Publicar la web | 0.4834 | 1 | 0.3952 | no |
RESUMEN: 14 consultas; el documento que responde sale primero en 14; con coseno ≥ 0,64 en 4; coseno más bajo de todas las parejas = 0.2346
```

## Qué se decide (F29)
- **El umbral 0,64 no sirve para buscar:** con él, 10 de las 14 consultas no habrían traído su documento por significado (entre ellas «qué hago antes de publicar», 0,6032). Se queda solo para las sugerencias de conexión, que comparan documento con documento (para eso se midió, `umbral.md`).
- **Sin suelo medido.** No hay un número que separe: el coseno bueno más bajo (0,4084, «caché») está por debajo del coseno ajeno más alto de otra consulta (0,5259). Lo que sí acierta siempre es el **orden**: el documento que responde sale primero en las 14. Por eso la lista «significado» trae los `N_SIGNIFICADO = 20` visibles más cercanos y RRF los mezcla con «palabras» y «activación».
- **«coseno > 0»** solo aparta lo que no tiene nada en común. Con bge-m3 no aparta nada (el coseno más bajo de las 84 parejas es 0,2346); hace falta para embedders que pueden dar 0, como el falso de las pruebas de aceptación (E11: la paella no puede salir buscando «baja de un empleado»).
- Límite de la medida: 6 documentos y 14 consultas inventadas; no es un corpus real. Si con datos reales la cola de 20 trae ruido, la palanca es `N_SIGNIFICADO` (una línea), no un umbral.

## Ronda B4: suelo medido (decisión 2 del encargo B4)

19-12-2026. Mismo modelo, `bge-m3:567m` del Ollama local (huella `7907646426070047…`), por el camino de verdad: PGlite con pgvector, `crearDocumento` → `indexarPendientes` → coseno de pgvector, y «por palabras» con `buscar()` sin la lista «significado». Guion: `docs/plan/medidas/medir-suelo.mts`. Se lanza desde la raíz de un árbol con el código:
- `npx tsx docs/plan/medidas/medir-suelo.mts "$(pwd)"`: documentos largos;
- `CORTOS=1 npx tsx docs/plan/medidas/medir-suelo.mts "$(pwd)"`: documentos cortos.

Solo lee Ollama.

### Qué se mide
- **Corpus:** los 6 documentos de B3 (unos 1.500 caracteres), los 4 de la sonda de la revisión B3 (`objetivo`, `horario`, `nominas`, `formulario`) más 2 notas de ruido, y **3 documentos largos nuevos** de 7.990 caracteres (`incorporacion`, `acta`, `estilo`), con el dato buscado en medio de otros temas.
- **Consultas:** 37 con respuesta y 18 sin relación con el corpus.
  - Con respuesta: 13 frases, 12 de **una y dos palabras** y 12 sin ninguna palabra del documento.
  - Sin relación: 12 frases y 6 de una palabra.
- **Segunda pasada (`CORTOS=1`):** los mismos documentos con solo su título y su primera frase, como un episodio. Las consultas de los tres largos no se miden ahí, porque su dato ya no está en la primera frase.
- **Primera versión descartada:** llevaba «reparar el pinchazo de una bicicleta» como consulta sin relación. No lo es: el manual habla del aparcamiento de bicicletas, con coseno 0,4668, y además encaja por palabras. Se cambió por «cómo se afina una guitarra».

### Resultado
| | documentos largos | documentos cortos |
|---|---|---|
| coseno más alto de una consulta **sin relación** | **0,4108** («mi gato duerme todo el día») | 0,4017 («jirafa» → paella) |
| coseno más bajo de lo que responde **sin compartir palabras** | **0,4223** («indentación») | 0,3572 («recuperar lo que se borró») |
| mayor distancia de lo que responde al mejor | **0,0366** | 0,0242 |

**Un suelo absoluto solo no basta.**
- Entre 0,4108 y 0,4223 separa las dos cosas en los documentos largos.
- Pero en la sonda de la revisión, el fijado «Cómo pedir vacaciones» da 0,48 con «qué hago antes de publicar». Queda sobre cualquier suelo que no pierda buenas, y como es fijado pasaría delante.
- Un margen relativo solo tampoco basta: «zanahoria morada» seguiría trayendo lo menos lejano.

**Se decide:** un documento entra en la lista «significado» si cumple dos condiciones:
- su coseno es **≥ 0,415** (`SUELO_BGE_M3`);
- y está **a no más de 0,05 del mejor visible** (`MARGEN_SIGNIFICADO`).

Por qué esos números:
- 0,415 queda entre 0,4108 y 0,4223, algo más cerca de lo sin relación: perder una buena cuesta más que traer ruido.
- 0,05 está por encima de 0,0366, la mayor distancia medida.
- Con los documentos largos, la regla **no pierde ninguna buena y no deja pasar ninguna sin relación**.
- Con los cortos pierde «sueldo» (0,3871) y «recuperar lo que se borró» (0,3572), de una y dos palabras. Esas dos ya salían detrás de documentos sin relación (en el puesto 3, con 0,41 y 0,37 delante). Ningún suelo las salva sin dejar pasar lo que no tiene relación (0,4017).

**Dónde vive el suelo:**
- Es del modelo medido: `crearEmbedderOllama` lo lleva en `sueloBusqueda`.
- Un embedder sin medir no tiene suelo ni margen, y sigue como antes (`coseno > 0`). Es el caso del falso de las pruebas de aceptación, que no se tocan. Si se le aplicara el margen, E15 dejaría de pasar: con ese falso, «Receta de paella valenciana» queda a 0,33 del mejor.
- Los falsos de las pruebas unitarias llevan el suelo de bge-m3 y dan 0,3 a lo que no tiene relación, no 0.

**Comprobado con la sonda de la revisión** (`docs/plan/revision/sondas-b3/sonda-b3-busqueda.mts`, bge-m3 real, con F34):
```text
«qué hago antes de publicar» → 1 resultados: objetivo:ambos
«zanahoria morada» → 0 resultados:
como el gancho (limit 3): objetivo:ambos
orden de Bea igual con y sin las notas de Alba: true
OK: búsqueda
```
Antes de F34 daba `fijado3:significado, fijado1:significado, fijado2:significado` con `limit 3`, y 10 resultados con «zanahoria morada».

**Límites:**
- Son 15 documentos y 55 consultas inventadas, no un corpus real.
- Los márgenes son pequeños: 0,0042 entre el suelo y la consulta sin relación más alta, y 0,0073 entre el suelo y la buena más baja. Si con datos reales se pierde lo bueno o entra ruido, las palancas son `SUELO_BGE_M3` y `MARGEN_SIGNIFICADO` (una línea cada una), y esta medida se repite con el guion.
- Lo que encaja por palabras no depende del suelo: un fijado que comparte una palabra con la consulta sigue pasando delante (D8 y decisión 1 del encargo B4).

### Límite conocido (revisión B4, observación; aceptado por el coordinador en B5)
Lo fijado pasa delante si encaja **por palabras**, aunque sea por una sola palabra común de una petición larga. El gancho y el plugin buscan con la petición entera (hasta 500 caracteres), así que con fijados largos y peticiones largas puede volver lo de I1 de B3 por palabras.
- **Sonda:** `docs/plan/revision/sondas-b4/sonda-b4-fijados-palabras.mts`. En su corpus, todos los documentos comparten el relleno «reunión del equipo».
- **Resultado:** «antes de publicar, ¿qué revisa el equipo?» con `limit: 3` trae los tres fijados (por palabras) y deja fuera el objetivo.
- **Se acepta así:** es lo que fija la decisión 1 de B4 (lo fijado que responde por palabras pasa delante). Si con datos reales pasa a menudo, la palanca es pedir algo más que una palabra común para que lo fijado pase delante. Eso es una decisión nueva, no un arreglo.

### Salida literal, documentos largos
```text
modelo bge-m3:567m · 15 documentos · indexados 15
largo del cuerpo (caracteres): mínimo 1480, máximo 7990
| consulta | tipo | responde | coseno | puesto | los 3 más cercanos | por palabras |
|---|---|---|---|---|---|---|
| qué hago antes de publicar | frase | publicar o objetivo | 0.6032 | 1 | publicar 0.6032, objetivo 0.5603, formulario 0.4800 | sí |
| ¿se puede desplegar un viernes? | frase | viernes | 0.7167 | 1 | viernes 0.7167, horario 0.4770, incorporacion 0.4293 | sí |
| por qué fallaba el test de login | frase | login | 0.7150 | 1 | login 0.7150, estilo 0.4793, acta 0.4544 | sí |
| cómo restauro una copia de la base de datos | frase | copias | 0.6905 | 1 | copias 0.6905, ruido1 0.5349, ruido2 0.5249 | sí |
| cuándo tengo que pedir las vacaciones | frase | vacaciones o formulario | 0.7064 | 1 | formulario 0.7064, vacaciones 0.6483, paella 0.5259 | sí |
| hay alguna norma sobre desplegar antes de un festivo | frase | viernes | 0.5858 | 1 | viernes 0.5858, formulario 0.4590, incorporacion 0.4339 | sí |
| qué pasos sigo para sacar una versión de la web | frase | publicar o objetivo | 0.5661 | 1 | publicar 0.5661, objetivo 0.5023, copias 0.4909 | sí |
| dónde están las copias nocturnas | frase | copias | 0.4642 | 1 | copias 0.4642, login 0.3520, objetivo 0.3221 | sí |
| cómo me conecto desde casa | frase | incorporacion | 0.5540 | 1 | incorporacion 0.5540, acta 0.4419, publicar 0.4375 | sí |
| a qué versión de PostgreSQL migramos | frase | acta | 0.5385 | 1 | acta 0.5385, copias 0.4595, estilo 0.4360 | sí |
| uso tabuladores o espacios para sangrar | frase | estilo | 0.4572 | 1 | estilo 0.4572, acta 0.4083, login 0.3694 | sí |
| quién lleva las nóminas | frase | nominas | 0.6574 | 1 | nominas 0.6574, vacaciones 0.4223, acta 0.4126 | sí |
| a qué hora cierra la oficina el viernes | frase | horario | 0.7001 | 1 | horario 0.7001, incorporacion 0.4785, viernes 0.4759 | sí |
| caché | corta | publicar o objetivo | 0.5196 | 1 | objetivo 0.5196, publicar 0.4084, incorporacion 0.4032 | sí |
| despliegue | corta | viernes | 0.4993 | 1 | viernes 0.4993, incorporacion 0.3774, acta 0.3620 | sí |
| zona horaria | corta | login | 0.6004 | 1 | login 0.6004, horario 0.5026, incorporacion 0.4403 | sí |
| pg_restore | corta | copias | 0.5441 | 1 | copias 0.5441, acta 0.4727, objetivo 0.4670 | sí |
| vacaciones | corta | vacaciones o formulario | 0.6051 | 1 | formulario 0.6051, vacaciones 0.5862, incorporacion 0.4495 | sí |
| portada móvil | corta | publicar o objetivo | 0.4834 | 1 | publicar 0.4834, objetivo 0.4707, acta 0.4268 | sí |
| VPN | corta | incorporacion | 0.5481 | 1 | incorporacion 0.5481, acta 0.4344, copias 0.3718 | sí |
| WireGuard | corta | incorporacion | 0.4425 | 1 | incorporacion 0.4425, acta 0.3743, viernes 0.3583 | sí |
| PostgreSQL 16 | corta | acta | 0.4826 | 1 | acta 0.4826, copias 0.4101, incorporacion 0.3499 | sí |
| tabuladores | corta | estilo | 0.3954 | 2 | acta 0.4203, estilo 0.3954, objetivo 0.3745 | sí |
| nóminas | corta | nominas | 0.5891 | 1 | nominas 0.5891, acta 0.4166, estilo 0.3891 | sí |
| gestoría | corta | nominas | 0.5160 | 1 | nominas 0.5160, acta 0.4164, vacaciones 0.4129 | sí |
| respaldo nocturno | sin palabras | copias | 0.4711 | 1 | copias 0.4711, viernes 0.4323, login 0.4178 | no |
| sueldo | sin palabras | nominas | 0.4339 | 3 | acta 0.4405, incorporacion 0.4360, nominas 0.4339 | no |
| salario de este mes | sin palabras | nominas | 0.4708 | 1 | nominas 0.4708, acta 0.4665, vacaciones 0.4648 | no |
| indentación | sin palabras | estilo | 0.4223 | 2 | acta 0.4416, estilo 0.4223, incorporacion 0.4174 | no |
| días libres en verano | sin palabras | vacaciones o formulario | 0.5175 | 1 | vacaciones 0.5175, formulario 0.5001, horario 0.4508 | no |
| lanzar a producción el fin de semana | sin palabras | viernes | 0.5254 | 1 | viernes 0.5254, acta 0.4493, incorporacion 0.4452 | sí |
| recuperar lo que se borró | sin palabras | copias | 0.4494 | 2 | objetivo 0.4861, copias 0.4494, ruido1 0.4197 | no |
| entrar en la red interna desde fuera | sin palabras | incorporacion | 0.5240 | 1 | incorporacion 0.5240, acta 0.4788, publicar 0.4778 | sí |
| cuándo abrimos por la mañana | sin palabras | horario | 0.5951 | 1 | horario 0.5951, incorporacion 0.5114, login 0.4520 | no |
| cambio de motor de bases relacionales | sin palabras | acta | 0.4448 | 4 | copias 0.4594, ruido2 0.4581, ruido1 0.4565 | sí |
| fallo de autenticación de madrugada | sin palabras | login | 0.6259 | 1 | login 0.6259, copias 0.4584, incorporacion 0.4321 | sí |
| vaciar la memoria intermedia | sin palabras | publicar o objetivo | 0.4002 | 4 | acta 0.4237, estilo 0.4220, incorporacion 0.4194 | sí |
| zanahoria morada | sin relación | — | — | — | paella 0.3311, acta 0.2934, objetivo 0.2807 | nada |
| el partido de fútbol del domingo | sin relación | — | — | — | viernes 0.4066, horario 0.3861, login 0.3579 | incorporacion |
| cuántas patas tiene una araña | sin relación | — | — | — | incorporacion 0.3319, acta 0.3295, estilo 0.3267 | nada |
| la capital de Mongolia | sin relación | — | — | — | login 0.2551, incorporacion 0.2456, paella 0.2407 | nada |
| los anillos de Saturno | sin relación | — | — | — | estilo 0.2630, acta 0.2578, vacaciones 0.2300 | nada |
| mi gato duerme todo el día | sin relación | — | — | — | login 0.4108, copias 0.3941, incorporacion 0.3857 | incorporacion |
| precio de un billete de avión a Tokio | sin relación | — | — | — | incorporacion 0.3545, acta 0.3475, formulario 0.3082 | nada |
| cómo se juega al ajedrez | sin relación | — | — | — | estilo 0.3942, paella 0.3818, incorporacion 0.3455 | nada |
| cómo se afina una guitarra | sin relación | — | — | — | incorporacion 0.3874, estilo 0.3805, copias 0.3620 | nada |
| dinosaurios del Jurásico | sin relación | — | — | — | acta 0.2476, login 0.2398, nominas 0.2322 | nada |
| poesía medieval | sin relación | — | — | — | estilo 0.2952, login 0.2500, acta 0.2486 | nada |
| pescar truchas en el río | sin relación | — | — | — | incorporacion 0.3421, acta 0.3348, objetivo 0.3243 | paella |
| jirafa | sin relación | — | — | — | paella 0.3771, acta 0.3642, incorporacion 0.3545 | nada |
| tango | sin relación | — | — | — | acta 0.3730, estilo 0.3563, incorporacion 0.3517 | nada |
| volcán | sin relación | — | — | — | vacaciones 0.3555, objetivo 0.3508, incorporacion 0.3492 | nada |
| zanahoria | sin relación | — | — | — | incorporacion 0.3106, acta 0.2894, nominas 0.2851 | nada |
| Saturno | sin relación | — | — | — | acta 0.3356, ruido1 0.3056, vacaciones 0.3008 | nada |
| ajedrez | sin relación | — | — | — | paella 0.3845, nominas 0.3628, acta 0.3586 | nada |
RESUMEN: 37 consultas con respuesta (12 de 1 y 2 palabras, 7 sin ninguna palabra del documento) y 18 sin relación
  coseno más bajo del documento que responde: 0.3954 (tabuladores)
  ídem, entre las que no encajan por palabras: 0.4223 (indentación)
  coseno más alto de una consulta sin relación: 0.4108 (mi gato duerme todo el día → login)
  mayor distancia del que responde al mejor: 0.0366
  REGLA coseno ≥ 0.415 y ≥ mejor − 0.05: no pierde ninguna buena (sin palabras) y no deja pasar ninguna sin relación
  suelo 0.400: buenas bajo el suelo 1 (sin palabras que las salven 0) · sin relación que pasan 2 (el partido de fútbol del domingo, mi gato duerme todo el día)
  suelo 0.410: buenas bajo el suelo 2 (sin palabras que las salven 0) · sin relación que pasan 1 (mi gato duerme todo el día)
  suelo 0.415: buenas bajo el suelo 2 (sin palabras que las salven 0) · sin relación que pasan 0
  suelo 0.420: buenas bajo el suelo 2 (sin palabras que las salven 0) · sin relación que pasan 0
  suelo 0.440: buenas bajo el suelo 4 (sin palabras que las salven 2: sueldo, indentación) · sin relación que pasan 0
  suelo 0.450: buenas bajo el suelo 7 (sin palabras que las salven 3: sueldo, indentación, recuperar lo que se borró) · sin relación que pasan 0
  suelo 0.460: buenas bajo el suelo 8 (sin palabras que las salven 3: sueldo, indentación, recuperar lo que se borró) · sin relación que pasan 0
  suelo 0.480: buenas bajo el suelo 11 (sin palabras que las salven 5: respaldo nocturno, sueldo, salario de este mes, indentación, recuperar lo que se borró) · sin relación que pasan 0
  suelo 0.500: buenas bajo el suelo 14 (sin palabras que las salven 5: respaldo nocturno, sueldo, salario de este mes, indentación, recuperar lo que se borró) · sin relación que pasan 0
```

### Salida literal, documentos cortos (`CORTOS=1`)
```text
modelo bge-m3:567m · 15 documentos cortos (título y primera frase) · indexados 15
largo del cuerpo (caracteres): mínimo 51, máximo 119
| consulta | tipo | responde | coseno | puesto | los 3 más cercanos | por palabras |
|---|---|---|---|---|---|---|
| qué hago antes de publicar | frase | publicar o objetivo | 0.6041 | 1 | objetivo 0.6041, publicar 0.5989, formulario 0.4392 | sí |
| ¿se puede desplegar un viernes? | frase | viernes | 0.7182 | 1 | viernes 0.7182, horario 0.4193, incorporacion 0.3800 | sí |
| por qué fallaba el test de login | frase | login | 0.7180 | 1 | login 0.7180, publicar 0.3848, estilo 0.3794 | sí |
| cómo restauro una copia de la base de datos | frase | copias | 0.6694 | 1 | copias 0.6694, ruido1 0.4425, ruido2 0.4369 | sí |
| cuándo tengo que pedir las vacaciones | frase | vacaciones o formulario | 0.7375 | 1 | formulario 0.7375, vacaciones 0.6839, horario 0.4563 | sí |
| hay alguna norma sobre desplegar antes de un festivo | frase | viernes | 0.6188 | 1 | viernes 0.6188, vacaciones 0.4554, formulario 0.4381 | sí |
| qué pasos sigo para sacar una versión de la web | frase | publicar o objetivo | 0.5440 | 1 | publicar 0.5440, objetivo 0.5214, copias 0.4810 | sí |
| dónde están las copias nocturnas | frase | copias | 0.4909 | 1 | copias 0.4909, login 0.3355, objetivo 0.2837 | sí |
| quién lleva las nóminas | frase | nominas | 0.6898 | 1 | nominas 0.6898, incorporacion 0.4110, vacaciones 0.3948 | sí |
| a qué hora cierra la oficina el viernes | frase | horario | 0.6833 | 1 | horario 0.6833, viernes 0.4966, incorporacion 0.4483 | sí |
| caché | corta | publicar o objetivo | 0.5147 | 1 | objetivo 0.5147, publicar 0.4964, incorporacion 0.3247 | sí |
| despliegue | corta | viernes | 0.4278 | 1 | viernes 0.4278, paella 0.3268, copias 0.3218 | sí |
| zona horaria | corta | login | 0.5459 | 1 | login 0.5459, horario 0.4992, incorporacion 0.4177 | sí |
| pg_restore | corta | copias | 0.4606 | 1 | copias 0.4606, objetivo 0.3559, publicar 0.3531 | sí |
| vacaciones | corta | vacaciones o formulario | 0.5977 | 1 | vacaciones 0.5977, formulario 0.5886, viernes 0.3871 | sí |
| portada móvil | corta | publicar o objetivo | 0.6043 | 1 | publicar 0.6043, objetivo 0.5150, acta 0.3595 | sí |
| nóminas | corta | nominas | 0.5942 | 1 | nominas 0.5942, acta 0.3849, ruido1 0.3430 | sí |
| gestoría | corta | nominas | 0.5102 | 1 | nominas 0.5102, acta 0.3770, incorporacion 0.3580 | sí |
| respaldo nocturno | sin palabras | copias | 0.4668 | 1 | copias 0.4668, login 0.4071, acta 0.3944 | no |
| sueldo | sin palabras | nominas | 0.3871 | 3 | horario 0.4114, vacaciones 0.3944, nominas 0.3871 | no |
| salario de este mes | sin palabras | nominas | 0.4335 | 1 | nominas 0.4335, horario 0.4296, vacaciones 0.4106 | no |
| días libres en verano | sin palabras | vacaciones o formulario | 0.4996 | 1 | formulario 0.4996, vacaciones 0.4894, horario 0.4440 | no |
| lanzar a producción el fin de semana | sin palabras | viernes | 0.4661 | 1 | viernes 0.4661, copias 0.3978, formulario 0.3881 | no |
| recuperar lo que se borró | sin palabras | copias | 0.3572 | 3 | publicar 0.3719, objetivo 0.3715, copias 0.3572 | no |
| cuándo abrimos por la mañana | sin palabras | horario | 0.5852 | 1 | horario 0.5852, incorporacion 0.5363, viernes 0.3990 | no |
| fallo de autenticación de madrugada | sin palabras | login | 0.6494 | 1 | login 0.6494, copias 0.4259, viernes 0.3881 | sí |
| vaciar la memoria intermedia | sin palabras | publicar o objetivo | 0.4236 | 1 | publicar 0.4236, objetivo 0.4068, copias 0.3769 | sí |
| zanahoria morada | sin relación | — | — | — | paella 0.3472, objetivo 0.2807, publicar 0.2626 | nada |
| el partido de fútbol del domingo | sin relación | — | — | — | viernes 0.3745, login 0.3354, copias 0.3237 | nada |
| cuántas patas tiene una araña | sin relación | — | — | — | acta 0.3410, formulario 0.2934, paella 0.2859 | nada |
| la capital de Mongolia | sin relación | — | — | — | login 0.2539, horario 0.2439, publicar 0.2399 | nada |
| los anillos de Saturno | sin relación | — | — | — | acta 0.2884, estilo 0.2283, login 0.2003 | nada |
| mi gato duerme todo el día | sin relación | — | — | — | login 0.3820, copias 0.3767, horario 0.3251 | incorporacion |
| precio de un billete de avión a Tokio | sin relación | — | — | — | vacaciones 0.2985, formulario 0.2935, horario 0.2909 | nada |
| cómo se juega al ajedrez | sin relación | — | — | — | estilo 0.3833, paella 0.3698, incorporacion 0.3209 | nada |
| cómo se afina una guitarra | sin relación | — | — | — | estilo 0.3803, copias 0.3155, publicar 0.3138 | nada |
| dinosaurios del Jurásico | sin relación | — | — | — | paella 0.2614, acta 0.2563, copias 0.2467 | nada |
| poesía medieval | sin relación | — | — | — | login 0.2464, paella 0.2448, formulario 0.2444 | nada |
| pescar truchas en el río | sin relación | — | — | — | paella 0.3389, estilo 0.3098, publicar 0.2804 | paella |
| jirafa | sin relación | — | — | — | paella 0.4017, login 0.3297, horario 0.3228 | nada |
| tango | sin relación | — | — | — | estilo 0.3713, paella 0.3514, incorporacion 0.3183 | nada |
| volcán | sin relación | — | — | — | vacaciones 0.3290, objetivo 0.3222, ruido1 0.3198 | nada |
| zanahoria | sin relación | — | — | — | paella 0.3080, horario 0.2598, ruido1 0.2506 | nada |
| Saturno | sin relación | — | — | — | acta 0.3017, ruido1 0.2705, ruido2 0.2599 | nada |
| ajedrez | sin relación | — | — | — | paella 0.3989, acta 0.3211, incorporacion 0.3198 | nada |
RESUMEN: 27 consultas con respuesta (8 de 1 y 2 palabras, 7 sin ninguna palabra del documento) y 18 sin relación
  coseno más bajo del documento que responde: 0.3572 (recuperar lo que se borró)
  ídem, entre las que no encajan por palabras: 0.3572 (recuperar lo que se borró)
  coseno más alto de una consulta sin relación: 0.4017 (jirafa → paella)
  mayor distancia del que responde al mejor: 0.0242
  REGLA coseno ≥ 0.415 y ≥ mejor − 0.05: pierde «sueldo» (0.3871); pierde «recuperar lo que se borró» (0.3572)
  suelo 0.400: buenas bajo el suelo 2 (sin palabras que las salven 2: sueldo, recuperar lo que se borró) · sin relación que pasan 1 (jirafa)
  suelo 0.410: buenas bajo el suelo 2 (sin palabras que las salven 2: sueldo, recuperar lo que se borró) · sin relación que pasan 0
  suelo 0.415: buenas bajo el suelo 2 (sin palabras que las salven 2: sueldo, recuperar lo que se borró) · sin relación que pasan 0
  suelo 0.420: buenas bajo el suelo 2 (sin palabras que las salven 2: sueldo, recuperar lo que se borró) · sin relación que pasan 0
  suelo 0.440: buenas bajo el suelo 5 (sin palabras que las salven 3: sueldo, salario de este mes, recuperar lo que se borró) · sin relación que pasan 0
  suelo 0.450: buenas bajo el suelo 5 (sin palabras que las salven 3: sueldo, salario de este mes, recuperar lo que se borró) · sin relación que pasan 0
  suelo 0.460: buenas bajo el suelo 5 (sin palabras que las salven 3: sueldo, salario de este mes, recuperar lo que se borró) · sin relación que pasan 0
  suelo 0.480: buenas bajo el suelo 8 (sin palabras que las salven 5: respaldo nocturno, sueldo, salario de este mes, lanzar a producción el fin de semana, recuperar lo que se borró) · sin relación que pasan 0
  suelo 0.500: buenas bajo el suelo 10 (sin palabras que las salven 6: respaldo nocturno, sueldo, salario de este mes, días libres en verano, lanzar a producción el fin de semana, recuperar lo que se borró) · sin relación que pasan 0
```
