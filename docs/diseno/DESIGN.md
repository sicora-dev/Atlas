# DESIGN — mundo visual de Atlas (ronda 1; marca de la ronda 5)

## Escena y registro
Alba abre Atlas entre dos tareas, en el portátil a media tarde o en el móvil desde el sofá por la noche, para recuperar qué se decidió o qué aprendieron sus agentes. Necesita calma y una sola cosa en la que fijarse. Por eso: **registro de producto** (la interfaz sirve a la tarea), estrategia de color **contenida** (neutros fríos + un acento ámbar ≤10 %) y una sola excepción con **paleta completa**: los lóbulos del grafo, porque ahí el color es dato.

Metáfora: neuronas y sinapsis. El ámbar es la sinapsis que se enciende: botón principal, documento fijado, impulsos que recorren el grafo, la neurona viva de la marca. Nada más es ámbar.

## Tokens (`web/src/estilos/base.css`, OKLCH)
| Rol | Claro | Oscuro | Uso |
|---|---|---|---|
| `--fondo` | `0.993 0.002 260` | `0.165 0.014 266` | Página |
| `--capa` / `--capa-2` | `0.966 0.006 260` / `0.935 0.009 260` | `0.2 0.016 266` / `0.245 0.018 266` | Lateral, formularios en línea, bloques de código |
| `--linea` / `--linea-fuerte` | `0.89 0.01 260` / `0.78 0.014 260` | `0.3` / `0.42` | Separadores, bordes de campo |
| `--tinta` / `--tinta-2` / `--tinta-3` | `0.22` / `0.42` / `0.52` | `0.95` / `0.8` / `0.7` | Texto, secundario, marcadores |
| `--ambar` | `0.82 0.16 84` | `0.84 0.15 86` | Relleno del botón principal, impulsos, fijado |
| `--ambar-tinta` | `0.21 0.04 70` | igual | Texto sobre ámbar (contraste > 9:1) |
| `--ambar-texto` | `0.5 0.115 68` | `0.85 0.13 86` | Texto ámbar sobre fondo (motivos, «Otro proyecto») |
| `--ambar-suave` | `0.95 0.05 88` | `0.27 0.035 80` | Fondo de sugerencias, clave nueva, aviso |
| `--peligro`, `--bien` (+ `-suave`) | `0.54 0.19 27`, `0.52 0.12 150` | `0.72 0.16 27`, `0.76 0.13 150` | Revocar, inhabilitar, contradice; «Usada hoy» |
| `--lienzo` | `0.975 0.004 260` | `0.135 0.016 266` | Fondo del grafo (un punto más hundido que la página) |
| `--lobulo-0…6` | ámbar 78, verde azulado 195, coral 32, azul 258, verde 145, magenta 340, oliva 110 | mismas tintas, más luz | Color de cada proyecto; el personal siempre `--lobulo-0` |

El tema sigue al sistema; `data-tema="claro|oscuro"` en `<html>` lo fuerza (botón en la lateral, se guarda en `localStorage`). Fondos sin crema: neutro frío casi blanco en claro, azul noche en oscuro.

Espacio: 4 · 8 · 12 · 16 · 24 · 32 · 48 · 72 px. Radios: 6 · 10 · 14 px y píldora. Capas z: pegado 10, menú 20, hoja 30, aviso 40. Movimiento: 160–240 ms, `cubic-bezier(0.22, 1, 0.36, 1)`; con `prefers-reduced-motion` todo es instantáneo y no hay impulsos.

## Tipografía (servida en local, `web/public/fonts/`, licencia OFL al lado)
- **IBM Plex Sans** 400/500/600 — toda la interfaz y el texto de los documentos. Escala fija 1,2: 12 · 14 · 16 · 19,2 · 23 · 30 · 40 px.
- **Fraunces** (variable) — solo títulos de pantalla, títulos de documento y nombres de proyecto. Da la voz de «libro de notas» frente a la sans de trabajo. Tracking ≥ −0,02 em.
- **IBM Plex Mono** 400 — claves, direcciones git y bloques para copiar.
- Texto largo a 68 caracteres de ancho, 1,7 de interlínea.

## Componentes base (`web/src/ui/base.tsx`, estilos en `estilos/*.css`)
- **Botón**: `principal` (ámbar, uno por pantalla), normal (borde), `peligro`, `texto`; tamaños normal (40 px) y `peque` (32 px). Estados: hover, activo, foco (anillo ámbar), deshabilitado, ocupado (`aria-busy`, ruedita).
- **Campo**: rótulo arriba, ayuda y error debajo; `aria-invalid` pinta el borde de peligro.
- **Ficha** (`aria-pressed`): filtros y selección múltiple. En el grafo, la ficha quitada se ve tachada y con borde discontinuo.
- **Interruptor**: fijar, heredar acceso, publicar, solo cruces.
- **Estados**: `Esqueleto` (cargando, nunca ruedita en medio del contenido), `Vacio` (enseña qué hacer), `Fallo` (red → Reintentar; oculto/inexistente → mismo mensaje), `Tostada` (avisos breves).
- **Listas con separadores**, no tarjetas: documentos, proyectos, resultados, claves, cuentas, sesiones. Los únicos bloques con fondo son los que piden atención: clave recién creada, avisos y formularios en línea. Las sugerencias de conexión son neutras: el ámbar es solo de la acción principal.

## Tipos de documento: forma, no solo color
| Tipo | Glifo | Por qué |
|---|---|---|
| Episodio | círculo hueco con punto | un momento concreto |
| Nota | círculo discontinuo | provisional |
| Hecho | círculo lleno | sólido, comprobado |
| Decisión | rombo lleno | un punto de giro |
| Guía | triángulo hacia la derecha | pasos, avance |
| Concepto | hexágono hueco, más grande | tema que agrupa |

El glifo toma el color del proyecto; la forma dice el tipo. En el grafo el tamaño crece con las conexiones; lo fijado lleva anillo ámbar y lo poco usado se ve atenuado.

## Tipos de enlace: trazo
| Enlace | Trazo | Flecha |
|---|---|---|
| Relaciona | fino continuo | no |
| Depende de | continuo | sí |
| Parte de | grueso continuo | no |
| Contradice | punteado rojo | no |
| Sustituye | discontinuo largo | sí |
| Se basa en | discontinuo corto | sí |

Visto desde el otro extremo se lee al revés: «Lo necesita», «Lo contiene», «Sustituido por», «Lo usa como base».

## Grafo: un cerebro vivo que se lee bien
- **Lóbulos**: cada proyecto se agrupa alrededor de su centro, con un halo difuso de su color y el nombre encima. Los lóbulos se reparten en una elipse; el cerebro personal en medio. Colocación propia y determinista (`web/src/grafo/layout.ts`, fuerzas simples; no copia código de rsc-brain, así que no hace falta `NOTICE`).
- **Enlaces entre proyectos** = arcos que pasan por el centro (como el cuerpo calloso) **y** un círculo hueco en su mitad. Se reconocen sin color. En la ficha y la lista, además, «Otro proyecto: X».
- **Vida**: puntos de luz ámbar recorren enlaces al azar (máx. 4 a la vez). Al pasar el ratón o elegir un documento, se iluminan él y sus vecinos y el resto se apaga.
- **Orden de pintado:** halos de lóbulo → enlaces → impulsos → documentos → **rótulos** (capa propia, encima de todo, con `paint-order: stroke fill` y contorno del color del lienzo). Ningún enlace tacha un texto.
- **Nombre de cada lóbulo:** dentro de su lóbulo, sin pisar otro y en el sitio que menos documentos y enlaces tapa (`colocarRotulos` en `layout.ts`). Los lóbulos se separan tras colocarse para no solaparse nunca.
- **Arcos entre proyectos:** se prueban varias curvaturas y se elige la que no atraviesa un tercer lóbulo (`rutaArco`); si no hay ninguna limpia, la que menos entra.
- **Rótulos de documento:** ~12 px en pantalla sea cual sea el zoom; debajo, encima o al lado del nodo, el primer sitio libre; nunca se salen de lo que se ve. Prioridad: elegido, fijados, más conectados. En el móvil solo los fijados y el elegido con sus vecinos.
- Lienzo más hundido que la página, sin rejilla decorativa.

## Marca
**Atlas**, marca «la cuna»: una A sin vértice cuya cima es un arco concéntrico a una esfera ámbar. La esfera se hunde en la cuna y sobresale por arriba un 73 % de su diámetro. Formas rellenas sobre una retícula de 48, sin trazos ni travesaño. La A va en `currentColor` y la esfera en `--ambar`, el único acento.
- **Construcción** (`docs/diseno/logo/construir_marca.py`, ninguna coordenada a ojo): base 34; alto total 1,18 × base; esfera 0,47 × base (+3 % óptico); canal constante 2; la cuna acaba a 22° bajo el ecuador; pata 6 cuya pendiente sale de unir el pie con el fin de la cuna; bajo la esfera, puente de grosor constante 3, así el hueco de la A nunca se une al canal.
- **Tamaños:** `LogoAtlas` (`web/src/ui/LogoAtlas.tsx`) usa la versión pequeña hasta 24 px (pata 6,75, canal 2,6, puente 3,4) y la normal desde 25 px. Cabecera y menú a 26 px; «Entrar» e invitación a 32 px; favicon `web/public/favicon.svg`, la versión pequeña, que cambia de tinta con `prefers-color-scheme`.
- **Logotipo:** marca + «Atlas» en IBM Plex Sans 600 (comparación con Fraunces 700 y Plex 500 en `docs/diseno/logo/palabra.html`). La altura de mayúscula llega al centro de la esfera y la palabra comparte línea base con los pies de la A. En la web es texto vivo (`.marca b`); en los archivos sueltos, pasado a trazos.
- **Lámina, variantes y archivos:** `docs/diseno/logo/atlas-marca.html` (+ `.png` a 2x), `variantes.html`, `palabra.html`, `antes-despues.png` y `export/` (marca, logotipo, logotipo blanco, favicon, icono de app de 512 y banners del README de 1280×640 con lema).
- El espacio privado de cada persona sigue llamándose «Mi cerebro» / «cerebro personal»: describe su espacio, no el producto.

En «Entrar», un grafo de mentira dibujado con el mismo cálculo del grafo (no hay datos reales sin sesión).