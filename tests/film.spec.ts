import { expect, test, type Page } from '@playwright/test'
import { exportFilm, exportSound, tab } from './lightbox-ui.ts'

async function loadDrawing(page: Page, flat = false) {
  await page.addInitScript(() => {
    // These pixel regions belong to the flat overhead plate.
    if (!localStorage.getItem('sand-lightbox.film.1'))
      localStorage.setItem('sand-lightbox.film.1', JSON.stringify({ camera: 'flat' }))
    if (!localStorage.getItem('sand-lightbox.2'))
      localStorage.setItem(
        'sand-lightbox.2',
        JSON.stringify([
          {
            tool: 'finger',
            radius: 20,
            points: [
              [40, 670],
              [862, 670],
            ],
          },
        ]),
      )
  })
  await page.goto('/?lightbox' + (flat ? '&physics=2d' : ''))
  await expect(page.locator('#solver')).toContainText(flat ? '2D' : '3D')
}

async function sample(page: Page) {
  return page.locator('.paper canvas').evaluate((c: HTMLCanvasElement) => {
    const ctx = c.getContext('2d')!
    const band = (y: number) => {
      const data = ctx.getImageData(196, y, 676, 102).data
      let red = 0
      for (let i = 0; i < data.length; i += 4) red += data[i]
      return (red * 4) / data.length
    }
    const pixels = ctx.getImageData(108, 450, 864, 640).data
    let hash = 0
    for (let i = 0; i < pixels.length; i += 7) hash = Math.imul(hash ^ pixels[i], 16777619)
    return { top: band(470), bottom: band(980), hash }
  })
}

for (const flat of [false, true]) {
  test(`opening in ${flat ? '2D' : '3D'} keeps sliding after the last impact and settles without a cut`, async ({
    page,
  }) => {
    await loadDrawing(page, flat)
    await tab(page, 'look')
    await page.locator('#artifact').selectOption('none')
    await tab(page, 'draw')
    await page.locator('#new').click()
    // Reduced motion leaves Fresh sand at the end, ready to edit.
    await expect(page.locator('#position')).toHaveValue('1')
    const settled = await sample(page)
    const changes = await page.locator('.paper canvas').evaluate((c: HTMLCanvasElement) => {
      const position = document.querySelector<HTMLInputElement>('#position')!
      const ctx = c.getContext('2d')!
      function glass(progress: number) {
        position.valueAsNumber = progress
        position.dispatchEvent(new Event('input'))
        return ctx.getImageData(100, 860, 880, 235).data
      }
      // A pour-only take lasts 8.59 s. All airborne grains, including
      // rebounds, have landed by 6.8 s. Only the bed can move here.
      const a = glass(0.8)
      const b = glass(0.82)
      const again = glass(0.8)
      let moving = 0,
        changed = 0
      for (let i = 0; i < a.length; i += 4) {
        if (Math.abs(a[i] - b[i]) > 6) moving++
        if (a[i] !== again[i]) changed++
      }
      return { moving, changed }
    })
    expect(changes.moving).toBeGreaterThan(20000)
    expect(changes.changed).toBe(0)
    await page.locator('#position').fill('0.87')
    expect(await sample(page)).toEqual(settled)
    await tab(page, 'machine')
    await page.locator('#pour').uncheck()
    expect(await sample(page)).toEqual(settled)
  })

  test(`opening in ${flat ? '2D' : '3D'} builds a bed, scrubs exactly and leaves drawing contacts intact`, async ({
    page,
  }) => {
    await loadDrawing(page, flat)
    const finished = await sample(page)
    await page.locator('#rewind').click()
    const empty = await sample(page)
    expect(empty.top).toBeGreaterThan(235)
    expect(empty.bottom).toBeGreaterThan(235)
    const position = page.locator('#position')
    await position.fill('0.34')
    const partial = await sample(page)
    expect(partial.top).toBeLessThan(empty.top - 55)
    expect(partial.bottom).toBeGreaterThan(empty.bottom - 5)
    await page.locator('#cut').click()
    const poured = await sample(page)
    expect(poured.bottom).toBeLessThan(empty.bottom - 55)
    expect(poured.hash).not.toBe(finished.hash)
    await position.fill('1')
    expect(await sample(page)).toEqual(finished)
    await position.fill('0.34')
    expect(await sample(page)).toEqual(partial)
    await tab(page, 'machine')
    await page.locator('#pour').uncheck()
    expect(await sample(page)).toEqual(poured)
    await position.fill('1')
    expect(await sample(page)).toEqual(finished)
    await tab(page, 'look')
    await page.locator('#material').selectOption('quartz')
    const quartz = await sample(page)
    await tab(page, 'look')
    await page.locator('#material').selectOption('basalt')
    const basalt = await sample(page)
    expect(basalt.top).toBeLessThan(finished.top - 25)
    expect(quartz.top).toBeGreaterThan(finished.top + 8)
    await page.reload()
    await expect(page.locator('body.art main:not([inert])')).toBeVisible()
    await expect(page.locator('#material')).toHaveValue('basalt')
    await expect(page.locator('#cut')).toBeHidden()
    expect(await sample(page)).toEqual(basalt)
    await tab(page, 'look')
    await page.locator('#material').selectOption('river')
    expect(await sample(page)).toEqual(finished)
  })
}

test('Fresh sand plays the preparation and yields to the skip control or a new stroke', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await loadDrawing(page, true)
  const position = page.locator('#position')
  const replay = page.locator('#replay')
  await tab(page, 'draw')
  await page.locator('#new').click()
  await expect(replay).toHaveText('Pause')
  await expect.poll(() => position.evaluate((el: HTMLInputElement) => el.valueAsNumber)).toBeGreaterThan(0)
  await page.locator('#cut').click()
  await expect(position).toHaveValue('1')
  await expect(replay).toHaveText('Replay')
  const full = await sample(page)
  await tab(page, 'draw')
  await page.locator('#new').click()
  await expect(replay).toHaveText('Pause')
  await page.locator('.paper canvas').click()
  await expect(position).toHaveValue('1')
  await expect(replay).toHaveText('Replay')
  expect((await sample(page)).hash).not.toEqual(full.hash)
  await page.locator('#undo').click()
  expect(await sample(page)).toEqual(full)
  await tab(page, 'machine')
  await page.locator('#pour').uncheck()
  await tab(page, 'draw')
  await page.locator('#new').click()
  await expect(replay).toBeDisabled()
  expect(await sample(page)).toEqual(full)
})

test('2D falls back to matching Canvas lighting mid-pour without losing moving grains', async ({ page }) => {
  await page.route('**/bed-test', (route) => route.fulfill({ contentType: 'text/html', body: '<main></main>' }))
  await page.goto('/bed-test')
  const result = await page.evaluate(async () => {
    const path = '/src/lightbox/'
    const { flatBed }: typeof import('../src/lightbox/bed.ts') = await import(path + 'bed.ts')
    const { supplyForFilm }: typeof import('../src/lightbox/deposition.ts') = await import(path + 'deposition.ts')
    const { at } = supplyForFilm()
    const contexts: WebGL2RenderingContext[] = []
    const get = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, options?: object) {
      const context = Reflect.apply(get, this, [kind, options])
      if (context instanceof WebGL2RenderingContext) contexts.push(context)
      return context
    } as typeof get
    const bed = flatBed()
    HTMLCanvasElement.prototype.getContext = get
    const ctx = bed.canvas.getContext('2d')!
    function pixels(time: number) {
      bed.seek(-1, at(time), 'quartz')
      return ctx.getImageData(0, 0, bed.canvas.width, bed.canvas.height).data
    }
    const before = pixels(4.1)
    const next = pixels(4.5)
    const gl = contexts[0]
    const live = gl && !gl.isContextLost()
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
    const lost = gl?.isContextLost()
    function compare(a: Uint8ClampedArray, b: Uint8ClampedArray) {
      let error = 0
      for (let i = 0; i < a.length; i++) error = Math.max(error, Math.abs(a[i] - b[i]))
      return error
    }
    const error = Math.max(compare(before, pixels(4.1)), compare(next, pixels(4.5)))
    bed.dispose()
    return { live, lost, error }
  })
  expect(result.live).toBe(true)
  expect(result.lost).toBe(true)
  expect(result.error).toBeLessThanOrEqual(2)
})

test('a pour-only take can play without WebGL or WebGPU', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'gpu', { value: undefined })
    const get = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: Parameters<typeof get>) {
      return args[0].startsWith('webgl') ? null : get.apply(this, args)
    } as typeof get
    localStorage.setItem('sand-lightbox.2', '[]')
  })
  await page.goto('/?lightbox')
  await expect(page.locator('#solver')).toContainText('2D')
  await expect(page.locator('#camera')).toBeDisabled()
  await expect(page.locator('#replay')).toBeEnabled()
  await expect(page.locator('#export')).toBeEnabled()
  await page.locator('#position').fill('0.45')
  const mid = await sample(page)
  expect(mid.bottom).toBeGreaterThan(mid.top + 70)
  await tab(page, 'machine')
  await page.locator('#pour').uncheck()
  await expect(page.locator('#replay')).toBeDisabled()
  await expect(page.locator('#export')).toBeDisabled()
  await tab(page, 'machine')
  await page.locator('#pour').check()
  await page.locator('#rewind').click()
  await page.locator('#replay').click()
  await expect(page.locator('#replay')).toHaveText('Pause')
  await page.locator('#replay').click()
  await expect(page.locator('#replay')).toHaveText('Play')
})

test('the preview speaker seeks and reuses each take independently of the MP4 audio switch', async ({ page }) => {
  await loadDrawing(page)
  await page.locator('#speed').selectOption('2')
  await exportSound(page, false)
  await page.keyboard.press('m')
  await expect(page.locator('#listen')).toHaveAttribute('aria-pressed', 'true')
  const audio = await page.evaluate(() => {
    const buffers: AudioBuffer[] = []
    const offsets: number[] = []
    const original = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (when, offset = 0) {
      buffers.push(this.buffer!)
      offsets.push(offset)
      original.call(this, when, offset)
    }
    const click = (id: string) => document.getElementById(id)!.click()
    const play = () => {
      click('replay')
      click('replay')
    }
    try {
      play()
      const position = document.querySelector<HTMLInputElement>('#position')!
      position.value = '0.356'
      position.dispatchEvent(new Event('input'))
      play()
      // A change that leaves the soundtrack alone resumes the same buffer.
      const move = document.querySelector<HTMLSelectElement>('#move')!
      move.value = 'handheld'
      move.dispatchEvent(new Event('change'))
      play()
      const select = document.querySelector<HTMLSelectElement>('#material')!
      select.value = 'basalt'
      select.dispatchEvent(new Event('change'))
      play()
      click('pour')
      play()
      return {
        offsets,
        // Every start on the flat plate schedules sand and drawing together.
        reused: [0, 1].every(i => buffers[i] === buffers[i + 2] && buffers[i + 2] === buffers[i + 4]),
        changed: [0, 1].every(i => buffers[i + 4] !== buffers[i + 6] && buffers[i + 6] !== buffers[i + 8]),
        seconds: buffers[0].duration,
      }
    } finally {
      AudioBufferSourceNode.prototype.start = original
    }
  })
  expect(audio.seconds).toBeCloseTo(11.349, 2)
  expect(audio.offsets.map((x) => Math.round(x * 1000))).toEqual([0, 4040, 4040, 4040, 0].flatMap(t => [t, t]))
  expect(audio.reused).toBe(true)
  expect(audio.changed).toBe(true)
  await expect(page.locator('#sound')).not.toBeChecked()
})

test('sound level ramps during playback without seeking and survives reload', async ({ page }) => {
  await loadDrawing(page, true)
  await tab(page, 'camera')
  await page.locator('#camera').selectOption('crane')
  await expect(page.locator('#machine')).toBeChecked()
  const volume = page.locator('#volume')
  await expect(volume).toHaveValue('35')
  await page.locator('#listen').click()
  const ramps = await page.evaluate(() => {
    const levels: number[] = []
    let starts = 0
    const { linearRampToValueAtTime } = AudioParam.prototype
    const { start } = AudioBufferSourceNode.prototype
    AudioParam.prototype.linearRampToValueAtTime = function (level, time) {
      levels.push(level)
      return linearRampToValueAtTime.call(this, level, time)
    }
    AudioBufferSourceNode.prototype.start = function (...args) {
      starts++
      start.apply(this, args)
    }
    try {
      document.getElementById('replay')!.click()
      const slider = document.querySelector<HTMLInputElement>('#volume')!
      for (const value of [0, 12]) {
        slider.valueAsNumber = value
        slider.dispatchEvent(new Event('input'))
      }
      slider.dispatchEvent(new Event('change'))
      for (const key of ['sand', 'drawing', 'joints']) {
        const channel = document.querySelector<HTMLInputElement>('#' + key + '-volume')!
        channel.valueAsNumber = key === 'joints' ? 0 : 28
        channel.dispatchEvent(new Event('input'))
        channel.dispatchEvent(new Event('change'))
      }
      return { starts, levels }
    } finally {
      AudioParam.prototype.linearRampToValueAtTime = linearRampToValueAtTime
      AudioBufferSourceNode.prototype.start = start
    }
  })
  expect(ramps).toEqual({ starts: 3, levels: [0.35, 0, 0.12, 0.28, 0.28, 0] })
  await expect(page.locator('#level')).toHaveText('12%')
  await page.reload()
  for (const key of ['sand', 'drawing', 'joints'])
    await expect(page.locator('#' + key + '-volume')).toHaveValue(key === 'joints' ? '0' : '28')
  await expect(volume).toHaveValue('12')
  await expect(page.locator('#level')).toHaveText('12%')
})

test('the editor encodes the measured pour, drawing contacts and final hold into one MP4', async ({ page }) => {
  await loadDrawing(page)
  const aac = await page.evaluate(async () => {
    const config = { codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 1, bitrate: 128000 }
    return typeof AudioEncoder !== 'undefined' && (await AudioEncoder.isConfigSupported(config)).supported
  })
  test.skip(!aac, 'This Chrome build has no AAC encoder')
  await page.locator('#speed').selectOption('2')
  await tab(page, 'look')
  await page.locator('#material').selectOption('basalt')
  await tab(page, 'sound')
  await page.locator('#volume').fill('17')
  const download = page.waitForEvent('download', { timeout: 75000 })
  await exportFilm(page)
  const file = await download
  await expect(page.locator('#status')).toContainText('MP4 ready')
  await page.evaluate(() => {
    const input = document.createElement('input')
    input.type = 'file'
    input.id = 'proof'
    document.body.appendChild(input)
  })
  await page.locator('#proof').setInputFiles(await file.path())
  const result = await page.evaluate(async () => {
    const file = document.querySelector<HTMLInputElement>('#proof')!.files![0]
    const video = document.createElement('video')
    const url = URL.createObjectURL(file)
    video.src = url
    await new Promise((resolve, reject) => {
      video.onloadeddata = resolve
      video.onerror = reject
    })
    const c = document.createElement('canvas')
    c.width = 1080
    c.height = 1920
    const ctx = c.getContext('2d')!
    async function at(t: number) {
      await new Promise((resolve) => {
        video.onseeked = resolve
        video.currentTime = t
      })
      ctx.drawImage(video, 0, 0)
      const data = ctx.getImageData(300, 918, 210, 8).data
      return (data.reduce((sum, value, i) => sum + (i % 4 === 0 ? value : 0), 0) * 4) / data.length
    }
    const bare = await at(0.15),
      poured = await at(7.15),
      drawn = await at(10.9)
    URL.revokeObjectURL(url)
    const decoder = new OfflineAudioContext(1, 1, 48000)
    const track = (await decoder.decodeAudioData(await file.arrayBuffer())).getChannelData(0)
    function rms(a: number, b: number) {
      const band = track.subarray(a * 48000, b * 48000)
      return Math.sqrt(band.reduce((n, v) => n + v * v, 0) / band.length)
    }
    return {
      width: video.videoWidth,
      height: video.videoHeight,
      duration: video.duration,
      bare,
      poured,
      drawn,
      pickup: rms(0.85, 1.1),
      pour: rms(2.2, 5.2),
      pause: rms(7.05, 7.45),
      stroke: rms(8.15, 8.55),
      hold: rms(9.65, 11.25),
    }
  })
  expect(result.width).toBe(1080)
  expect(result.height).toBe(1920)
  expect(result.duration).toBeCloseTo(11.35, 1)
  expect(result.bare).toBeGreaterThan(result.poured + 75)
  expect(result.drawn).toBeGreaterThan(result.poured + 75)
  expect(result.pickup).toBeGreaterThan(0.002)
  expect(result.pour).toBeGreaterThan(0.002)
  expect(result.pour).toBeLessThan(0.004)
  expect(result.stroke).toBeGreaterThan(0.0006)
  expect(result.stroke).toBeLessThan(result.pour)
  // The 17% export should be about half the default level after decoding.
  expect(Math.max(result.pickup, result.pour, result.stroke)).toBeLessThan(0.007)
  expect(result.pause).toBeLessThan(0.001)
  expect(result.hold).toBeLessThan(0.001)
})

test('loss of the tray device mid-pour preserves the take and resumes on the same 2D frame', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript(() => {
    const request = GPUAdapter.prototype.requestDevice
    GPUAdapter.prototype.requestDevice = async function (...args) {
      const device = await request.apply(this, args)
      window.addEventListener('lose-tray', () => device.destroy(), { once: true })
      return device
    }
  })
  await loadDrawing(page)
  await tab(page, 'look')
  await page.locator('#material').selectOption('quartz')
  await page.locator('#position').fill('0.39')
  await page.evaluate(() => window.dispatchEvent(new Event('lose-tray')))
  await expect(page.locator('#solver')).toContainText('2D')
  await expect(page.locator('#position')).toHaveValue('0.39')
  await expect(page.locator('#material')).toHaveValue('quartz')
  const fallback = await sample(page)
  await page.locator('#position').fill('1')
  const final = await sample(page)
  await page.goto('/?lightbox&physics=2d')
  await expect(page.locator('#solver')).toContainText('2D')
  expect(await sample(page)).toEqual(final)
  await page.locator('#position').fill('0.39')
  expect(await sample(page)).toEqual(fallback)
  expect(errors).toEqual([])
})

test('a local drawing recording can be loaded and reset', async ({ page }) => {
  await loadDrawing(page, true)
  await tab(page, 'sound')
  await page.locator('#recordings summary').click()
  const wave = Buffer.alloc(44 + 9600)
  wave.write('RIFF')
  wave.writeUInt32LE(wave.length - 8, 4)
  wave.write('WAVEfmt ', 8)
  wave.writeUInt32LE(16, 16)
  wave.writeUInt16LE(1, 20)
  wave.writeUInt16LE(1, 22)
  wave.writeUInt32LE(48000, 24)
  wave.writeUInt32LE(96000, 28)
  wave.writeUInt16LE(2, 32)
  wave.writeUInt16LE(16, 34)
  wave.write('data', 36)
  wave.writeUInt32LE(9600, 40)
  for (let i = 0; i < 4800; i++) wave.writeInt16LE(Math.sin(i * 0.1) * 20000, 44 + i * 2)
  await page.locator('#drawing-clip').setInputFiles({ name: 'brush.wav', mimeType: 'audio/wav', buffer: wave })
  await page.locator('#drawing-reset').click()
  await expect(page.locator('#drawing-clip')).toHaveValue('')
  await expect(page.locator('#drawing-reset')).toBeHidden()
})
