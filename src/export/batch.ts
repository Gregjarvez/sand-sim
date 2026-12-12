import { BlobReader, BlobWriter, TextReader, ZipWriter } from '@zip.js/zip.js'
import type { Movie } from '../contract.ts'
import type { Take } from '../shots.ts'
import { rendererFor } from '../renderer.ts'
import { encode } from './index.ts'

// Encode sequentially so only one full-resolution scene and encoder are live.
// ZIP entries use storage mode. Already compressed movies need no deflate pass.
export async function batch(
  takes: Take[],
  movie: Movie,
  relief: boolean,
  progress: (value: number, label: string) => void,
  signal: AbortSignal,
) {
  const zip = new ZipWriter(new BlobWriter('application/zip'), { level: 0, useWebWorkers: false })
  for (const [i, take] of takes.entries()) {
    signal.throwIfAborted()
    const label = i + 1 + ' / ' + takes.length + ' · ' + take.name
    const clip = await encode(
      take.shot,
      movie,
      rendererFor(take.shot, relief),
      (value) => progress((i + value) / takes.length, label),
      signal,
    )
    const prefix =
      String(i + 1).padStart(2, '0') + '-' + take.name.replace(/[^\p{L}\p{N}_-]+/gu, '-').toLowerCase()
    await zip.add(prefix + '.mp4', new BlobReader(clip), { signal })
    await zip.add(prefix + '.json', new TextReader(JSON.stringify(take, null, 2)), { signal })
  }
  signal.throwIfAborted()
  return zip.close()
}
