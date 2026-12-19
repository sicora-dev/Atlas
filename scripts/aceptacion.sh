#!/bin/bash
# Pruebas de aceptación (D12): dice cuántas pasan y cuántas no. Sale con 1 si falla alguna.
# No forma parte de scripts/check.sh: hasta que exista el código, fallan por diseño.
cd "$(dirname "$0")/.." || exit 2
salida="${TMPDIR:-/tmp}/aceptacion-$$.json"
npx vitest run --config tests/aceptacion/vitest.config.ts --reporter=default --reporter=json --outputFile.json="$salida" "$@"
codigo=$?
if [ -s "$salida" ]; then
  node -e '
    const r = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"))
    const t = r.testResults.flatMap((f) => f.assertionResults)
    const pasan = t.filter((x) => x.status === "passed")
    const fallan = t.filter((x) => x.status !== "passed")
    const id = (x) => (x.title.match(/^E\d+/) || [x.title])[0]
    console.log(`ACEPTACION: ${pasan.length} pasan, ${fallan.length} fallan, de ${t.length}`)
    console.log(`PASAN: ${pasan.map(id).sort().join(" ") || "ninguna"}`)
    console.log(`FALLAN: ${fallan.map(id).sort().join(" ") || "ninguna"}`)
  ' "$salida"
  rm -f "$salida"
else
  echo "ACEPTACION: sin resultados (vitest no llegó a ejecutar)"
fi
exit $codigo
