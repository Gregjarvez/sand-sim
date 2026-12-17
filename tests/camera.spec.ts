import { expect, test } from '@playwright/test'
import { tab } from './lightbox-ui.ts'

test('the Lightbox opens on a camera above the tray and draws where the pointer meets the glass', async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('sand-lightbox.2')) localStorage.setItem('sand-lightbox.2', '[]')
  })
  await page.goto('/?physics=2d')
  await expect(page.locator('body.art main:not([inert])')).toBeVisible({ timeout: 15000 })
  const camera = page.locator('#camera')
  await expect(camera).toHaveValue('crane')
  await tab(page, 'stage')
  await page.locator('#pour').uncheck()
  await tab(page, 'camera')
  await camera.selectOption('side')
  const canvas = page.locator('.paper canvas')
  const box = (await canvas.boundingBox())!
  // The three-quarter camera aims at the centre of the glass.
  const centre = [680, 462]
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2, { steps: 4 })
  await page.mouse.up()
  await expect(page.locator('#status')).toContainText('saved')
  const stroke = await page.evaluate(() => JSON.parse(localStorage.getItem('sand-lightbox.2')!).at(-1))
  const [x, y] = stroke.points[0]
  expect(Math.hypot(x - centre[0], y - centre[1])).toBeLessThan(3)
  // From the left of the near side, a move to the right in the picture
  // also comes back towards the camera.
  const end = stroke.points.at(-1)
  expect(end[0]).toBeGreaterThan(x + 20)
  expect(end[1]).toBeGreaterThan(y + 10)

  const lit = () =>
    canvas.evaluate((c: HTMLCanvasElement) => {
      const data = c.getContext('2d')!.getImageData(0, 0, 1080, 1920).data
      let hash = 0
      for (let i = 0; i < data.length; i += 16) hash = Math.imul(hash ^ data[i], 16777619)
      return hash
    })
  const side = await lit()
  // Option-drag orbits the camera and becomes a custom view.
  await page.keyboard.down('Alt')
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2 - 30, { steps: 3 })
  await page.mouse.up()
  await page.keyboard.up('Alt')
  await expect(camera).toHaveValue('custom')
  await expect(page.locator('#view-orbit-value')).toHaveText('-56°')
  const orbited = await lit()
  expect(orbited).not.toBe(side)
  const strokes = await page.evaluate(() => JSON.parse(localStorage.getItem('sand-lightbox.2')!).length)
  expect(strokes).toBe(1)
  await page.reload()
  await expect(page.locator('body.art main:not([inert])')).toBeVisible()
  await expect(camera).toHaveValue('custom')
  expect(await lit()).toBe(orbited)
  await tab(page, 'camera')
  await camera.selectOption('side')
  expect(await lit()).toBe(side)
  await tab(page, 'camera')
  await camera.selectOption('flat')
  await expect(page.locator('#boom')).toBeHidden()
  expect(await lit()).not.toBe(side)
})

test('a movie through a moving camera matches the scrubbed preview', async ({ page }) => {
  await page.route('**/camera-test', (route) => route.fulfill({ contentType: 'text/html', body: '<main></main>' }))
  await page.goto('/camera-test')
  const result = await page.evaluate(async () => {
    const root = '/src/'
    const { replay }: typeof import('../src/replay/replay.ts') = await import(root + 'replay/replay.ts')
    const { views }: typeof import('../src/camera/camera.ts') = await import(root + 'camera/camera.ts')
    const { backlight }: typeof import('../src/sand/backlight.ts') = await import(root + 'sand/backlight.ts')
    const settings = {
      backlight: backlight(205, 75),
      brightness: 0.65,
      artifact: 'candle' as const,
      setting: 'rain' as const,
      tray: 'brass' as const,
      pour: true,
      material: 'river' as const,
      view: views.side,
      move: 'push' as const,
      machine: true,
      scout: true,
    }
    async function renderer(frames: number) {
      const canvas = document.createElement('canvas')
      canvas.width = 1080
      canvas.height = 1920
      const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true })!
      const film = await replay(canvas, frames, '2d')
      film.configure(settings)
      film.reset([
        {
          tool: 'palm',
          radius: 56,
          points: [
            [1230, 78],
            [65, 850],
          ],
        },
      ])
      function at(time: number, acting?: import('../src/robot/acting.ts').Acting) {
        film.draw(time, undefined, 0, undefined, { acting })
        const words = new Uint32Array(ctx.getImageData(0, 0, 1080, 1920).data.buffer)
        let hash = 0
        for (const word of words) hash = Math.imul(hash ^ word, 16777619)
        return hash
      }
      return { at, film }
    }
    const preview = await renderer(0)
    const movie = await renderer(15 * 60)
    try {
      const times = [0, 0.09, 0.2, 0.33, 0.6, 1]
      const reference = times.map((t) => movie.at(t))
      const reverse = times
        .slice()
        .reverse()
        .map((t) => preview.at(t))
        .reverse()
      // The machine stands in the set and can be left out of the film.
      const drawing = preview.at(0.6)
      preview.film.configure({ ...settings, brightness: 1 })
      const brighter = preview.at(0.6)
      preview.film.configure({ ...settings, machine: false })
      const bare = preview.at(0.6)
      preview.film.configure({ ...settings, view: undefined })
      const flat = preview.at(1)
      const spatial = !!movie.film.camera && !preview.film.camera
      const directed = {
        ...settings,
        tracking: 'story' as const,
        story: { markers: [{ start: 0, name: 'Detail' as const, pip: 'sleepy' as const }] },
      }
      preview.film.configure(directed)
      movie.film.configure(directed)
      const asleep = preview.at(0.6)
      const exported = movie.at(0.6)
      const { storyTime }: typeof import('../src/story/storyTime.ts') = await import(root + 'story/storyTime.ts')
      const duration = movie.film.duration
      const edit = storyTime([{ start: 0, name: 'Detail', acting: [{ at: 60, pause: 1, seconds: 1,
        reaction: 'focus', gaze: 'scan', gesture: 'inspect', ears: 'uneven', chirp: 'curious' }] }], duration)!
      const held = (render: typeof movie, age: number) => {
        const t = duration * 0.6 + age
        return render.at(edit.sourceAt(t), edit.actingAt(t))
      }
      const lookingLeft = held(movie, 0.25)
      const lookingRight = held(movie, 0.75)
      const animated = lookingLeft !== lookingRight && held(preview, 0.75) === lookingRight && held(preview, 0.25) === lookingLeft
      preview.film.configure({ ...directed, story: { markers: [{ start: 0, name: 'Detail', pip: 'focus' }] } })
      const focused = preview.at(0.6)
      return {
        performance: animated && asleep === exported && focused !== asleep,
        reference,
        reverse,
        moving: new Set(reference).size === times.length,
        flat: flat !== reference.at(-1),
        relit: brighter !== drawing,
        machine: drawing === reference[4] && bare !== drawing,
        spatial,
      }
    } finally {
      preview.film.dispose()
      movie.film.dispose()
    }
  })
  expect(result.reverse).toEqual(result.reference)
  expect(result).toMatchObject({ moving: true, flat: true, spatial: true, machine: true, relit: true, performance: true })
})

test('cinematic shot buttons seek the current edit and the selected view survives reload', async ({ page }) => {
  await page.goto('/?physics=2d')
  await expect(page.locator('body.art main:not([inert])')).toBeVisible()
  const camera = page.locator('#camera')
  const shots = page.locator('#camera-shots')
  await tab(page, 'camera')
  await camera.selectOption('story')
  await expect(shots.locator('button')).toHaveText(['Mica', 'Tool', 'Artwork', 'Detail', 'Reveal'])
  await expect(page.locator('#manual-camera')).toBeHidden()
  const current = shots.locator('[aria-current=true]')
  await tab(page, 'camera')
  await expect(current).toHaveText('Mica')
  await page.locator('#replay').click()
  await shots.getByText('Detail').click()
  await expect(current).toHaveText('Detail')
  await expect(page.locator('#replay')).toHaveText('Pause')
  const offset = Number(await page.locator('#position').inputValue())
  await expect.poll(async () => Number(await page.locator('#position').inputValue())).toBeGreaterThan(offset)
  await page.locator('#replay').click()
  await shots.getByText('Detail').click()
  await expect(current).toHaveText('Detail')
  await expect(page.locator('#replay')).toHaveText('Play')
  await tab(page, 'camera')
  await shots.getByText('Reveal').click()
  await expect(page.locator('#position')).toHaveValue('1')
  await tab(page, 'stage')
  await page.locator('#machine').uncheck()
  await expect(shots.locator('button').first()).toHaveText('Artwork')
  await tab(page, 'stage')
  await page.locator('#machine').check()
  await tab(page, 'stage')
  await page.locator('#pour').check()
  await page.locator('#speed').selectOption('2')
  await expect(shots.locator('button')).toHaveText(['Pickup', 'Pour', 'Mica', 'Tool', 'Artwork', 'Detail', 'Reveal'])
  await tab(page, 'camera')
  await shots.getByText('Pour', { exact: true }).click()
  await expect(current).toHaveText('Pour')
  await camera.selectOption('arm')
  await page.reload()
  await expect(camera).toHaveValue('arm')
  await expect(current).toHaveText('Arm')
  await expect(shots.locator('button')).toHaveText(['Pickup', 'Pour', 'Arm', 'Reveal'])
  await tab(page, 'stage')
  await page.locator('#inspect').click()
  await expect(shots).toBeHidden()
  await tab(page, 'stage')
  await page.locator('#inspect').click()
  await tab(page, 'camera')
  await camera.selectOption('detail')
  await expect(shots.locator('button')).toHaveText(['Pickup', 'Pour', 'Detail', 'Reveal'])
  await tab(page, 'camera')
  await camera.selectOption('side')
  await expect(shots).toBeHidden()
  await expect(page.locator('#manual-camera')).toBeVisible()
})

test('Mica blocks the glass behind the visor even at full brightness', async ({ page }) => {
  await page.route('**/visor-test', (route) => route.fulfill({ contentType: 'text/html', body: '<main></main>' }))
  await page.goto('/visor-test')
  const result = await page.evaluate(async () => {
    const root = '/src/'
    const { replay }: typeof import('../src/replay/replay.ts') = await import(root + 'replay/replay.ts')
    const { views, visorInFrame }: typeof import('../src/camera/camera.ts') = await import(root + 'camera/camera.ts')
    const canvas = document.createElement('canvas')
    canvas.width = 1080
    canvas.height = 1920
    const c = canvas.getContext('2d', { alpha: false, willReadFrequently: true })!
    const film = await replay(canvas, 0, '2d')
    const settings = {
      view: { ...views.near, stop: 16 },
      material: 'river' as const,
      artifact: 'none' as const,
      pour: false,
      machine: true,
      scout: true,
    }
    film.configure(settings)
    // Hold the same pose halfway across a bare pane as the lamp changes.
    film.reset(
      [{ action: 'pour', tool: 'finger', radius: 40, points: [[230, 490], [1130, 490]] }],
      'replace',
      true,
    )
    const { firstContact, samples } = film.score
    const time = (firstContact + samples[Math.floor(samples.length / 2)].t) / film.duration
    function measure(brightness: number) {
      film.configure({ ...settings, brightness })
      film.draw(time)
      const p = film.pivot!
      const face = visorInFrame(film.camera!, p, p.scout!.lift)!
      const x = face.eyes![0] * canvas.width
      const y = face.eyes![1] * canvas.height
      // Sample between the eyes and on unobstructed glass above the head.
      function level(cy: number) {
        const pixels = c.getImageData(x - 4, cy - 4, 8, 8).data
        let sum = 0
        for (let i = 0; i < pixels.length; i += 4) {
          sum += 0.3 * pixels[i] + 0.6 * pixels[i + 1] + 0.1 * pixels[i + 2]
        }
        return (4 * sum) / pixels.length
      }
      return { visor: level(y), glass: level(y - face.width * canvas.width) }
    }
    try {
      return { dim: measure(0.5), normal: measure(1), bright: measure(1.25) }
    } finally {
      film.dispose()
    }
  })
  expect(result.normal.glass).toBeGreaterThan(200)
  expect(result.bright.glass - result.normal.glass).toBeGreaterThan(8)
  expect(result.bright.glass - result.dim.glass).toBeGreaterThan(90)
  expect(result.bright.visor).toBeLessThan(40)
  expect(Math.abs(result.bright.visor - result.dim.visor)).toBeLessThan(12)
})

test('light reflected onto the arm follows the exposed area across the whole pane', async ({ page }) => {
  await page.route('**/meter-test', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<canvas width="340" height="231"></canvas>' }),
  )
  await page.goto('/meter-test')
  const levels = await page.evaluate(async () => {
    const path = '/src/stage/lighting.ts'
    const { paneMeter }: typeof import('../src/stage/lighting.ts') = await import(path)
    const meter = paneMeter()
    const canvas = document.querySelector('canvas')!
    const c = canvas.getContext('2d')!
    function cover(left: number, width: number) {
      c.fillStyle = 'white'
      c.fillRect(0, 0, canvas.width, canvas.height)
      c.fillStyle = 'black'
      c.fillRect(left, 0, width, canvas.height)
      return meter(canvas)
    }
    return [cover(0, 0), cover(0, 170), cover(85, 170), cover(0, 340)]
  })
  expect(levels[0]).toBeCloseTo(1)
  expect(levels[1]).toBeCloseTo(0.5)
  expect(levels[2]).toBeCloseTo(0.5)
  expect(levels[3]).toBeCloseTo(0)
})

test('a close camera resolves sand facets while clear glass stays smooth', async ({ page }) => {
  await page.route('**/grain-test', (route) => route.fulfill({ contentType: 'text/html', body: '<main></main>' }))
  await page.goto('/grain-test')
  const result = await page.evaluate(async () => {
    const root = '/src/'
    const { replay }: typeof import('../src/replay/replay.ts') = await import(root + 'replay/replay.ts')
    const { views }: typeof import('../src/camera/camera.ts') = await import(root + 'camera/camera.ts')
    const canvas = document.createElement('canvas')
    canvas.width = 1080
    canvas.height = 1920
    const c = canvas.getContext('2d', { alpha: false, willReadFrequently: true })!
    const film = await replay(canvas, 0, '2d')
    const view = { ...views.crane, distance: 25, lens: 135, stop: 16, tilt: 90 }
    film.configure({ view, material: 'river', artifact: 'none', pour: false })
    function contrast(bare: boolean) {
      film.reset([], 'replace', bare)
      film.draw(1)
      const rgba = c.getImageData(440, 860, 200, 200).data
      let sum = 0
      for (let i = 4; i < rgba.length; i += 4) sum += Math.abs(rgba[i] - rgba[i - 4])
      return (4 * sum) / rgba.length
    }
    try {
      return { sand: contrast(false), clear: contrast(true), again: contrast(false) }
    } finally {
      film.dispose()
    }
  })
  expect(result.clear).toBeLessThan(2)
  expect(result.sand).toBeGreaterThan(5)
  expect(result.again).toEqual(result.sand)
})

test('story markers can be added, retimed, edited, restored, removed and regenerated', async ({ page }) => {
  await page.goto('/?physics=2d')
  await tab(page, 'camera')
  await expect(page.locator('#camera')).toHaveValue('story')
  const track = page.locator('.lane.camera .clip')
  const angle = (name: string) => page.locator(`.lane.camera .clip[aria-label^="${name}"]`)
  await expect(track).toHaveCount(6)
  await expect(track.first()).toHaveAttribute('title', /^Mica wakes/)
  await angle('Artwork').first().click()
  await expect(page.locator('#marker-blend')).toHaveValue('story')
  await page.locator('#marker-blend').selectOption('0')
  await expect(page.locator('#marker-blend')).toHaveValue('0')
  await page.locator('#marker-blend').selectOption('story')
  await expect(page.locator('#marker-blend')).toHaveValue('story')
  // The shots share the scrubber's width, from the first cut to the end.
  const scrubber = (await page.locator('#position').boundingBox())!
  const first = (await track.first().boundingBox())!
  const last = (await track.last().boundingBox())!
  expect(first.x).toBeCloseTo(scrubber.x, 0)
  expect(last.x + last.width).toBeCloseTo(scrubber.x + scrubber.width, 0)
  await page.locator('#position').fill('0.24')
  await page.locator('#marker-add').click()
  await expect(track).toHaveCount(7)
  await page.locator('#marker-angles [data-angle=Above]').click()
  await expect(page.locator('#marker-angles [data-angle=Above]')).toHaveAttribute('aria-pressed', 'true')
  await page.locator('#marker-blend').selectOption('0.4')
  await page.locator('#marker-zoom').fill('115')
  await page.locator('.story-effects summary').click()
  await page.locator('#marker-speed').selectOption('0.5')
  await page.locator('#marker-hue').selectOption('195')
  await page.locator('#marker-volume').fill('42')
  await expect(page.locator('#runtime')).toContainText('Story timing')
  const mark = angle('Above')
  await expect(mark).toHaveCount(1)
  // Slowing this shot changes its share of the timeline with adaptive pacing.
  const beforeDrag = Number(await page.locator('#position').inputValue())
  const box = (await mark.boundingBox())!
  await page.mouse.move(box.x, box.y + 20)
  await page.mouse.down()
  await page.mouse.move(box.x + 40, box.y + 20, { steps: 8 })
  await page.mouse.up()
  await expect.poll(async () => Number(await page.locator('#position').inputValue())).toBeGreaterThan(beforeDrag)
  await page.reload()
  await tab(page, 'camera')
  await expect(track).toHaveCount(7)
  await mark.click()
  await expect(page.locator('#marker-zoom')).toHaveValue('115')
  await expect(page.locator('#marker-speed')).toHaveValue('0.5')
  await expect(page.locator('#marker-hue')).toHaveValue('195')
  await expect(page.locator('#marker-volume')).toHaveValue('42')
  await expect(page.locator('#marker-blend')).toHaveValue('0.4')
  await page.locator('#marker-delete').click()
  await expect(track).toHaveCount(6)
  await page.locator('#undo').click()
  await expect(track).toHaveCount(7)
  await page.locator('#story-reset').click()
  await expect(track).toHaveCount(6)
  await expect(page.locator('#story-source')).toHaveText('Automatic')
})

test('a slow Mica portrait carries its edited timing into the MP4 with sound', async ({ page }) => {
  await page.goto('/?physics=2d')
  await tab(page, 'camera')
  await page.locator('.story-effects summary').click()
  const speed = page.locator('#marker-speed')
  await expect(speed).toHaveValue('auto')
  await speed.selectOption('1')
  await expect(speed).toHaveValue('1')
  await speed.selectOption('auto')
  await expect(page.locator('#runtime')).toContainText('18.2s')
  await speed.selectOption('0.5')
  await expect(page.locator('#runtime')).toContainText('18.7s')
  await page.getByText('Mica beats').click()
  await page.locator('#beat-add').click()
  await page.locator('#marker-pause').fill('0.75')
  await page.locator('#marker-pause').press('Tab')
  await expect(page.locator('#marker-pause')).toHaveValue('0.75')
  await page.locator('#marker-chirp').selectOption('happy')
  await page.locator('#marker-volume').fill('65')
  await page.locator('#marker-hue').selectOption('35')
  await expect(page.locator('#runtime')).toContainText('19.4s')
  await page.locator('#export').click()
  await page.locator('#quality').selectOption('draft')
  await page.locator('#sound').check()
  const ready = page.waitForEvent('download', { timeout: 75000 })
  await page.locator('#render').click()
  const download = await ready
  await page.evaluate(() => {
    const picker = document.createElement('input')
    picker.type = 'file'
    picker.id = 'story-movie'
    document.body.appendChild(picker)
  })
  await page.locator('#story-movie').setInputFiles(await download.path())
  const seconds = await page.locator('#story-movie').evaluate(async (input: HTMLInputElement) => {
    const video = document.createElement('video')
    const url = URL.createObjectURL(input.files![0])
    try {
      await new Promise((resolve, reject) => {
        video.onloadedmetadata = resolve
        video.onerror = reject
        video.src = url
      })
      return video.duration
    } finally {
      URL.revokeObjectURL(url)
    }
  })
  expect(seconds).toBeCloseTo(19.41, 1)
})

test('trying a different cut persists the edit and undo returns to the original', async ({ page }) => {
  await page.goto('/?physics=2d')
  await tab(page, 'camera')
  const shots = () => page.locator('.lane.camera .clip').evaluateAll((items) => items.map((b) => b.getAttribute('title')))
  const first = await shots()
  const next = page.getByRole('button', { name: 'New cut' })
  await next.click()
  const alternate = await shots()
  expect(alternate).not.toEqual(first)
  await page.locator('#undo').click()
  expect(await shots()).toEqual(first)
  await page.locator('#redo').click()
  await page.reload()
  await expect(next).toBeVisible()
  expect(await shots()).toEqual(alternate)
})

test('Scout can be removed from the pivot arm for a visit and is back on after reload', async ({ page }) => {
  await page.goto('/?physics=2d')
  await tab(page, 'stage')
  const scout = page.locator('#scout')
  await expect(scout).toBeChecked()
  await page.locator('#inspect').click()
  const frame = () => page.locator('.paper canvas').evaluate((c: HTMLCanvasElement) => c.toDataURL())
  const visible = await frame()
  await scout.uncheck()
  expect(await frame()).not.toBe(visible)
  await scout.check()
  expect(await frame()).toBe(visible)
  await page.locator('#inspect').click()
  await page.locator('#machine').uncheck()
  await expect(scout).toBeDisabled()
  await page.locator('#machine').check()
  await scout.uncheck()
  await page.reload()
  await tab(page, 'stage')
  await expect(scout).toBeChecked()
  // An older saved setting that turned him off is ignored.
  await page.evaluate(() => localStorage.setItem('sand-lightbox.film.1',
    JSON.stringify({ ...JSON.parse(localStorage.getItem('sand-lightbox.film.1') ?? '{}'), scout: false })))
  await page.reload()
  await tab(page, 'stage')
  await expect(scout).toBeChecked()
  await page.locator('#mechanism').selectOption('bridge')
  await expect(scout).toBeHidden()
})
