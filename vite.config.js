import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  base: process.env.NODE_ENV === 'production' ? '/static/' : '/',
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:8000',
      '/entrar': 'http://127.0.0.1:8000',
      '/sair': 'http://127.0.0.1:8000',
      '/conta': 'http://127.0.0.1:8000',
      '/gestao': 'http://127.0.0.1:8000',
      '/static': { target: 'http://127.0.0.1:8000', bypass(req) { if(req.url==='/static/catalog-example.svg') return '/catalog-example.svg' } },
      '/media': 'http://127.0.0.1:8000',
    },
  },
})
