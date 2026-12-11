import fs from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { defineConfig, type ViteDevServer } from 'vite'
import react from '@vitejs/plugin-react'
import { findHandoffFile } from './handoff.mjs'

const host = process.env.TAURI_DEV_HOST

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'letterlabs-handoff',
      configureServer(server: ViteDevServer) {
        server.middlewares.use('/handoff/job.dxf', (_req: IncomingMessage, res: ServerResponse) => {
          const file = findHandoffFile()
          if (!file) {
            res.statusCode = 404
            res.setHeader('Content-Type', 'text/plain; charset=utf-8')
            res.end('Handoff belum ada. Kirim seleksi dari CorelDRAW lewat LetterLabs Send.')
            return
          }
          res.setHeader('Content-Type', 'application/dxf')
          res.setHeader('Cache-Control', 'no-store')
          fs.createReadStream(file).pipe(res)
        })
      },
    },
  ],
  // Tauri expects fixed port and clear screen outside
  clearScreen: false,
  server: {
    port: 5173,
    strictPort: true,
    host: host || false,
    hmr: host ? { protocol: 'ws', host, port: 5174 } : undefined,
    watch: { ignored: ['**/src-tauri/**'] },
  },
  envPrefix: ['VITE_', 'TAURI_'],
  build: { target: 'es2022', sourcemap: false },
  test: undefined as never,
} as any)
