import { registerHooks } from 'node:module'

// The scene is built in a browser. Its shapes do not depend on the pictures
// painted on them, so a blank canvas is enough to build it here.
registerHooks({
  load(url, context, next) {
    const loaded = next(url, context)
    if (!url.includes('/src/') || !loaded.source) return loaded
    const source = loaded.source.toString()
    return source.includes('import.meta.env') ? { ...loaded, source: source.replaceAll('import.meta.env.BASE_URL', '"/"') } : loaded
  },
})

function context(canvas) {
  const pixels = (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(4 * w * h) })
  return new Proxy({}, {
    get: (target, key) => {
      if (key === 'canvas') return canvas
      if (key in target) return target[key]
      if (key === 'getImageData') return (x, y, w, h) => pixels(w, h)
      if (key === 'createImageData') return pixels
      if (String(key).startsWith('create')) return () => ({ addColorStop() {} })
      return () => ({ width: 0 })
    },
  })
}
globalThis.document ??= {
  createElement() {
    const canvas = { width: 0, height: 0 }
    const c = context(canvas)
    return Object.assign(canvas, { getContext: () => c })
  },
}
globalThis.Image ??= class {
  async decode() {}
}
globalThis.Path2D ??= class {}
