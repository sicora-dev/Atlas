// Vite importa las hojas de estilo como efecto.
declare module '*.css'

// Variables de Vite que usa la web. `VITE_API=falsa` compila con los datos de ejemplo (capturas).
interface ImportMetaEnv {
  readonly VITE_API?: string
}
interface ImportMeta {
  readonly env: ImportMetaEnv
}
