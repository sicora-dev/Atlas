// Marca de Atlas (la cuna): una A sin vértice cuya cima es un arco concéntrico a la esfera; la esfera se
// hunde en ella y sobresale por arriba. Formas rellenas sacadas de docs/diseno/logo/construir_marca.py
// (retícula de 48; construcción en docs/diseno/logo/atlas-marca.html). No retocar las coordenadas a mano:
// se regeneran con ese script. La A va en currentColor y la esfera en --ambar, el único acento.
// Hasta 24 px se usa la versión pequeña (pata 6,75, canal 2,6, puente 3,4); es la del favicon.
export function LogoAtlas({ size = 26 }: { size?: number }) {
  const pequena = size <= 24
  return (
    <svg class="logo-atlas" width={size} height={size} viewBox="3.94 3.88 40.12 40.12" aria-hidden="true" focusable="false">
      <path
        fill="currentColor"
        d={pequena
          ? 'M7 44L13.96 44L18.64 25.29A14.23 14.23 0 0 0 29.36 25.29L34.04 44L41 44L34.04 16.17A10.83 10.83 0 0 1 13.96 16.17Z'
          : 'M7 44L13.21 44L18.53 24.15A13.23 13.23 0 0 0 29.47 24.15L34.79 44L41 44L33.48 15.94A10.23 10.23 0 0 1 14.52 15.94Z'}
      />
      <circle cx="24" cy="12.11" r="8.23" fill="var(--ambar)" />
    </svg>
  )
}
