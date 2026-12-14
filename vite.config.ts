import { defineConfig } from 'vite'
import { sources } from './server/sources.ts'
import { studio } from './server/studio.ts'

// Discover the photo worker dependency on startup. Optimising it on the
// first conversion would reload the editor and discard the local photo.
export default defineConfig({
  plugins: [
    {
      name: 'sand-studio-chat',
      configureServer(server) {
        server.middlewares.use('/api/studio', studio)
        server.middlewares.use('/api/sources', sources)
      },
      configurePreviewServer(server) {
        server.middlewares.use('/api/studio', studio)
        server.middlewares.use('/api/sources', sources)
      },
    },
  ],
  optimizeDeps: { include: ['onnxruntime-web/wasm'] },
})
