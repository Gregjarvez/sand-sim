import { defineConfig } from 'vite'

// Discover the photo worker dependency on startup. Optimising it on the
// first conversion would reload the editor and discard the local photo.
export default defineConfig({
  optimizeDeps: { include: ['onnxruntime-web/wasm'] },
})
