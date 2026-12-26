import './app.css'
import Dietas from './pages/Dietas.svelte'
import { mount } from 'svelte'

const app = mount(Dietas, {
  target: document.getElementById('app'),
})

export default app
