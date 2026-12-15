import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'

// Tre app separate: ospiti (index), regia (staff) e tv/player (gira sul Mac).
// Il codice della regia non finisce mai nel bundle degli ospiti.
export default defineConfig({
  base: process.env.VITE_BASE ?? '/antinatale-2026/',
  plugins: [react()],
  build: {
    rollupOptions: {
      input: {
        ospiti: resolve(__dirname, 'index.html'),
        regia: resolve(__dirname, 'regia.html'),
        tv: resolve(__dirname, 'tv.html'),
      },
    },
  },
})
