import './app.css'
import Calendario from './pages/Calendario.svelte'
import { mount } from 'svelte'
import { initPWA } from './lib/pwa.svelte.js'

initPWA()

const app = mount(Calendario, {
  target: document.getElementById('app'),
})

export default app
