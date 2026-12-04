import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Keep the browser on one origin during development and desktop distribution.
const proxy = { '/api/v1': { target: 'http://127.0.0.1:8765', changeOrigin: false } }
export default defineConfig({
  plugins: [react()],
  server: { host: '127.0.0.1', port: 5173, strictPort: false, proxy },
  preview: { host: '127.0.0.1', proxy },
})
