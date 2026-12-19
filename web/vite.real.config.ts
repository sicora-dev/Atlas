// Vite para probar la web contra el servidor real en local (ronda 3 de diseño).
// Web en 3411; /api, /mcp y /kit van al servidor en 3412. Uso: npx vite --config web/vite.real.config.ts
import { defineConfig } from 'vite'
import preact from '@preact/preset-vite'

const servidor = process.env.CEREBRO_URL ?? 'http://127.0.0.1:3412'

export default defineConfig({
  root: 'web',
  plugins: [preact()],
  server: {
    host: '127.0.0.1',
    port: 3411,
    strictPort: true,
    proxy: {
      '/api': { target: servidor, changeOrigin: false },
      '/mcp': { target: servidor, changeOrigin: false },
      '/kit': { target: servidor, changeOrigin: false },
    },
  },
})
