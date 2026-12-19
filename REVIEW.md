# REVIEW — Atlas
1. **Fallo grave** = una persona ve o deduce datos de otra: documento, título, recuento, fecha, enlace, sugerencia, vecino, rastro de sesión o propuesta. Se arregla antes que cualquier otra cosa.
2. Cada afirmación lleva `archivo:línea` y, si puede, la orden que lo reproduce. Sin evidencia no es un hallazgo.
3. Mira primero: toda consulta de conocimiento une `VISIBLES_SQL` (`src/acceso/acceso.ts`) **antes** de `ORDER BY`, `LIMIT` o `count`; oculto e inexistente dan el mismo cuerpo 404; una clave de solo lectura da `FORBIDDEN` antes de mirar nada; un proyecto `personal` nunca se comparte; nada de `now()` en SQL.
4. `tests/aceptacion/**` y `src/dominio/tipos.ts` no se tocan en una ficha: si una prueba de aceptación falla, el fallo está en el código.
5. Lanza tú `bash scripts/check.sh` y `bash scripts/aceptacion.sh` y pega su última línea.
6. Detalles de estilo: cinco como máximo.
7. Dos vueltas como máximo; lo que quede va a `docs/plan/DUDAS.md` con su recomendación.
