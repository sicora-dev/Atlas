#!/bin/bash
# Orden única de comprobación: tipos, pruebas y compilación de la web. Sale con error si algo falla.
cd "$(dirname "$0")/.." || exit 2
fallos=()
npm run -s tipos || fallos+=("tipos")
npx vitest run || fallos+=("pruebas")
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s tests/hermes -p 'test_*.py' || fallos+=("pruebas del plugin de Hermes")
npx vite build --logLevel warn || fallos+=("compilación web")
if [ ${#fallos[@]} -gt 0 ]; then
  echo "FALLA: ${fallos[*]}"
  exit 1
fi
echo "OK: tipos, pruebas y compilación"
