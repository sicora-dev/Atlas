import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts', 'web/src/**/*.test.ts', 'web/src/**/*.test.tsx'],
    // Las pruebas de aceptación van en su propio proyecto: bash scripts/aceptacion.sh (D12).
    exclude: ['tests/aceptacion/**', '**/node_modules/**'],
    testTimeout: 30000,
    // Cada beforeEach arranca PGlite y aplica la migración. Con 12 archivos en paralelo y la máquina cargada pasó de
    // los 10 s por defecto (HookTimeoutError medido en la copia del arquitecto); 60 s evita ese falso rojo.
    hookTimeout: 60000,
    passWithNoTests: true,
  },
})
