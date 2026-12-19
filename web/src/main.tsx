import { render } from 'preact'
import { App } from './app/App'
import './estilos/base.css'
import './estilos/grafo.css'
import './estilos/pantallas.css'

const raiz = document.getElementById('app')
if (raiz) render(<App />, raiz)
