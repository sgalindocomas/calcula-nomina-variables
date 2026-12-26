import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    svelte(),
    {
      name: 'dietas-clean-url',
      configureServer(server) {
        server.middlewares.use((req, _res, next) => {
          if (req.url === '/dietas' || req.url === '/dietas/') {
            req.url = '/dietas.html'
          }
          next()
        })
      }
    }
  ],
  base: './',
  build: {
    rollupOptions: {
      input: {
        main: 'index.html',
        calculadora: 'calculadora.html',
        calendario: 'calendario.html',
        ced: 'ced.html',
        documentos: 'documentos.html',
        dietas: 'dietas.html'
      }
    }
  }
})
