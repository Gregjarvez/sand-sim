import { defineConfig, loadEnv } from 'vite'
import { compositions } from './server/compositions.ts'
import { sources } from './server/sources.ts'
import { studio } from './server/studio.ts'

// Discover the photo worker dependency on startup. Optimising it on the
// first conversion would reload the editor and discard the local photo.
export default defineConfig(({ mode }) => {
  // Photo and picture keys stay on the server. Without the VITE_ prefix they never
  // reach the browser bundle.
  const env = loadEnv(mode, process.cwd(), '')
  for (const name of ['PIXABAY_API_KEY', 'UNSPLASH_ACCESS_KEY', 'FAL_KEY', 'TYPESAFE_API_KEY', 'SAND_STUDIO_JEV_AUTO', 'SAND_STUDIO_LIBRARY'])
    if (env[name] && !process.env[name]) process.env[name] = env[name]
  return {
    plugins: [
      {
        name: 'sand-studio-chat',
        configureServer(server) {
          server.middlewares.use('/api/studio', studio)
          server.middlewares.use('/api/sources', sources)
          server.middlewares.use('/api/compositions', compositions)
        },
        configurePreviewServer(server) {
          server.middlewares.use('/api/studio', studio)
          server.middlewares.use('/api/sources', sources)
          server.middlewares.use('/api/compositions', compositions)
        },
      },
    ],
    optimizeDeps: { include: ['onnxruntime-web/wasm'] },
  }
})
