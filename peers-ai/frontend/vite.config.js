import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import fs from 'node:fs'

// peers-ai/.env.live (not in git), when present, makes this PC's app use the live server's data (PAI_API=https://...).
const liveFile = new URL('../.env.live', import.meta.url)
const live = fs.existsSync(liveFile) ? (fs.readFileSync(liveFile, 'utf8').match(/^PAI_API=(.+)$/m)?.[1] || '').trim().replace(/^"|"$/g, '').replace(/\/$/, '') : ''
const api = process.env.PAI_API || live || 'http://127.0.0.1:8811'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    // Libraries in their own files, so browsers keep them cached between app updates.
    rollupOptions: {
      output: {
        manualChunks: (id) => {
          if (!id.includes('node_modules')) return
          if (id.includes('recharts') || id.includes('d3-') || id.includes('victory')) return 'charts'
          if (id.includes('lucide-react')) return 'icons'
          if (id.includes('react')) return 'react'
        },
      },
    },
  },
  server: {
    host: '127.0.0.1',
    port: Number(process.env.PAI_PORT || 5181),
    strictPort: true,
    proxy: {
      '/api': { target: api, changeOrigin: true, secure: true },
      // Live call audio for Phone Link calls (voice service, port 8812).
      '/voice-stream': { target: 'ws://127.0.0.1:8812', ws: true, rewrite: (p) => p.replace(/^\/voice-stream/, '/stream') },
      // Dial and hang up through Phone Link on this PC.
      '/voice-local': { target: 'http://127.0.0.1:8812', rewrite: (p) => p.replace(/^\/voice-local/, '') },
    },
  },
})
