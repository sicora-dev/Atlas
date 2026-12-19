import { defineConfig } from 'vitest/config'

// Proyecto de Vitest aparte para las pruebas de aceptación (D12). Lo lanza scripts/aceptacion.sh.
// No entra en `vitest run` de scripts/check.sh (vitest.config.ts las excluye).
export default defineConfig({
  test: {
    root: new URL('../..', import.meta.url).pathname,
    include: ['tests/aceptacion/**/*.test.ts'],
    testTimeout: 120000,
    hookTimeout: 60000,
    fileParallelism: false,
    passWithNoTests: false,
  },
})
