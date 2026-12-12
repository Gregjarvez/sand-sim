import { mkdir, readFile, copyFile, writeFile } from 'node:fs/promises'
import { constants } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { chromium } from '@playwright/test'
import { createServer } from 'vite'
import { ideas } from '../src/ideas/generate.ts'
import { randomInt } from 'node:crypto'
import { parseTake, presets } from '../src/shots.ts'

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    fps: { type: 'string', default: '60' },
    size: { type: 'string', default: '1080' },
    loop: { type: 'boolean' },
    silent: { type: 'boolean' },
    out: { type: 'string', default: 'renders' },
    list: { type: 'boolean' },
    all: { type: 'boolean' },
    ideas: { type: 'string' },
    seed: { type: 'string' },
  },
})
const slug = (name) =>
  name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '') || 'scene'
if (values.list || (!values.all && !positionals.length && values.ideas === undefined)) {
  console.log(
    'npm run render -- golden-spiral scene.json [--size 1080] [--fps 60] [--loop] [--silent] [--out renders]',
  )
  console.log('npm run render -- --ideas 8 [--seed 73]')
  console.log('Available presets:', presets.map((p) => slug(p.name)).join(', '), 'or --all')
  process.exit(0)
}
const scenes = values.all ? [...presets] : []
for (const arg of positionals) {
  const take = presets.find((p) => slug(p.name) === slug(arg))
  scenes.push(take ?? parseTake(JSON.parse(await readFile(arg, 'utf8'))))
}
const generated = new Set()
if (values.ideas !== undefined) {
  const count = Number(values.ideas)
  const seed = values.seed === undefined ? randomInt(2 ** 32) : Number(values.seed)
  if (!Number.isSafeInteger(count) || count < 1 || !Number.isSafeInteger(seed) || seed < 0 || seed >= 2 ** 32)
    throw Error('Use a positive idea count and a 32-bit unsigned seed.')
  console.log('Idea seed', seed)
  while (generated.size < count) {
    const round = ideas((seed + Math.imul(generated.size, 0x9e3779b9)) >>> 0)
    for (const take of round.slice(0, count - generated.size)) {
      generated.add(take)
      scenes.push(take)
    }
  }
}
const fps = Number(values.fps)
const width = Number(values.size)
if (![30, 60].includes(fps) || ![540, 720, 1080].includes(width))
  throw Error('Use 30 or 60 fps and a width of 540, 720 or 1080.')
const movie = { width, height: (width * 16) / 9, fps, audio: !values.silent, bounce: values.loop }

await mkdir(values.out, { recursive: true })
const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, logLevel: 'error' })
let browser
try {
  await server.listen()
  browser = await chromium.launch({ channel: 'chrome' })
  const page = await browser.newPage()
  // Start with an empty document so preview and export never compete for a device.
  await page.route('**/batch.html', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Batch render</title>' }),
  )
  await page.goto(new URL('/batch.html', server.resolvedUrls.local[0]).href)
  for (const take of scenes) {
    console.log('Rendering', take.name)
    const download = page.waitForEvent('download', { timeout: 600000 }).catch(() => null)
    await page.evaluate(
      async ({ shot, movie }) => {
        const { rendererFor } = await import('/src/renderer.ts')
        const { encode } = await import('/src/export/index.ts')
        const blob = await encode(shot, movie, rendererFor(shot), () => {}, new AbortController().signal)
        const link = document.createElement('a')
        link.href = URL.createObjectURL(blob)
        link.download = 'studio.mp4'
        link.click()
        window.setTimeout(() => URL.revokeObjectURL(link.href), 30000)
      },
      { shot: take.shot, movie },
    )
    const result = await download
    if (!result || (await result.failure())) throw Error('Chrome download failed')
    const tmp = await result.path()
    for (let n = 1; ; n++) {
      const out = join(
        values.out,
        slug(take.name) + (values.loop ? '-loop' : '') + (n > 1 ? '-' + n : '') + '.mp4',
      )
      try {
        await copyFile(tmp, out, constants.COPYFILE_EXCL)
        console.log('Saved', out)
      } catch (err) {
        if (err.code !== 'EEXIST') throw err
        continue
      }
      if (generated.has(take)) {
        const file = out.slice(0, -4)
        for (let j = 0; ; j++) {
          try {
            await writeFile(file + (j ? '-scene-' + j : '') + '.json', JSON.stringify(take, null, 2), {
              flag: 'wx',
            })
            break
          } catch (e) {
            if (e.code !== 'EEXIST') throw e
          }
        }
      }
      break
    }
    await result.delete()
  }
} finally {
  await browser?.close()
  await server.close()
}
