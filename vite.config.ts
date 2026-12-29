import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// base: where the site is served from. "/" locally; the GitHub Pages workflow sets it to "/<repo>/".
export default defineConfig({
  base: process.env.BASE_PATH ?? '/',
  plugins: [react()],
})
