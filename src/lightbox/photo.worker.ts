import { interpret, type PhotoOptions } from './photo.ts'

self.onmessage = ({ data }: MessageEvent<{ pixels: Uint8ClampedArray; options: PhotoOptions }>) => {
  self.postMessage(interpret(data.pixels, data.options))
}
