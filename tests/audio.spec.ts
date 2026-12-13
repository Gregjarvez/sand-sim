import { expect, test } from '@playwright/test'

for (const monoOnly of [false, true]) {
  test(`MP4 keeps the audible gestures and silence in ${monoOnly ? 'the mono AAC fallback' : 'stereo'}`, async ({
    page,
  }) => {
    if (monoOnly)
      await page.addInitScript(() => {
        if (typeof AudioEncoder === 'undefined') return
        const check = AudioEncoder.isConfigSupported.bind(AudioEncoder)
        AudioEncoder.isConfigSupported = async (config) =>
          config.numberOfChannels === 1 ? check(config) : { supported: false, config }
      })
    await page.goto('/?relief=1')
    const aac = await page.evaluate(async (mono) => {
      if (typeof AudioEncoder === 'undefined') return false
      const config = {
        codec: 'mp4a.40.2',
        sampleRate: 48000,
        numberOfChannels: mono ? 1 : 2,
        bitrate: mono ? 128000 : 192000,
      }
      return (await AudioEncoder.isConfigSupported(config)).supported
    }, monoOnly)
    test.skip(!aac, 'AAC encoding is unavailable in this browser')
    const result = await page.evaluate(async () => {
      const src = '/src/'
      const { encode }: typeof import('../src/export/index.ts') = await import(src + 'export/index.ts')
      const { rake }: typeof import('../src/shots.ts') = await import(src + 'shots.ts')
      const { gestures }: typeof import('../src/lightbox/gesture.ts') = await import(src + 'lightbox/gesture.ts')
      const { lightboxAudio }: typeof import('../src/lightbox/foley.ts') = await import(src + 'lightbox/foley.ts')
      const { samples } = gestures([
        {
          tool: 'finger',
          radius: 26,
          points: [
            [100, 20],
            [100, 1220],
          ],
        },
      ])
      const calls: number[][] = []
      function customAudio(seconds: number, trim: number) {
        calls.push([seconds, trim])
        return lightboxAudio(
          {
            material: 'basalt',
            firstContact: 1.5,
            duration: 4,
            samples,
            prelude: (t) => ({ scoop: 0, flow: 0, impact: +(t > 0.35 && t < 0.72) }),
          },
          seconds,
          trim,
        )
      }
      const render = (audio: boolean) =>
        encode(
          { ...rake, duration: 4.01 },
          { audio, customAudio, width: 96, height: 96, fps: 30 },
          async (canvas) => ({
            name: 'Test card',
            grains: 0,
            async render() {
              canvas.getContext('2d')!.fillRect(0, 0, 96, 96)
            },
            dispose() {},
          }),
          () => {},
          new AbortController().signal,
        )
      await render(false)
      const clip = await render(true)
      const decoder = new OfflineAudioContext(1, 1, 48000)
      const decoded = await decoder.decodeAudioData(await clip.arrayBuffer())
      function level(start: number, end: number, channel = 0) {
        const track = decoded.getChannelData(channel)
        const slice = track.subarray(start * 48000, end * 48000)
        return Math.sqrt(slice.reduce((sum, s) => sum + s * s, 0) / slice.length)
      }
      return {
        calls,
        duration: decoded.duration,
        channels: decoded.numberOfChannels,
        impact: level(0.45, 0.65),
        gap: level(0.95, 1.35),
        line: level(1.7, 2.42),
        farSide: level(1.7, 2.42, decoded.numberOfChannels - 1),
        hold: level(3, 3.8),
      }
    })
    expect(result.calls).toEqual([[4, 2048]])
    expect(result.channels).toBe(monoOnly ? 1 : 2)
    if (!monoOnly) expect(result.line).toBeGreaterThan(1.2 * result.farSide)
    expect(result.duration).toBeCloseTo(4, 1)
    expect(result.impact).toBeGreaterThan(0.0012)
    expect(result.impact).toBeLessThan(0.0028)
    expect(result.line).toBeGreaterThan(0.001)
    expect(result.line).toBeLessThan(0.006)
    expect(result.gap).toBeLessThan(0.001)
    expect(result.hold).toBeLessThan(0.001)
  })
}

test('rake preview seeks in the score and rerenders only for audible edits', async ({ page }) => {
  const requests: string[] = []
  page.on('request', (request) => {
    if (request.url().endsWith('.wav')) requests.push(request.url())
  })
  await page.goto('/?relief=1')
  await expect(page.locator('#device')).toHaveText('Relief preview')
  const result = await page.evaluate(() => {
    const sources: AudioBufferSourceNode[] = []
    const offsets: number[] = []
    const { start } = AudioBufferSourceNode.prototype
    AudioBufferSourceNode.prototype.start = function (when, offset = 0) {
      sources.push(this)
      offsets.push(offset)
      start.call(this, when, offset)
    }
    const set = (id: string, value: number) => {
      const range = document.querySelector<HTMLInputElement>('#' + id)!
      range.valueAsNumber = value
      range.dispatchEvent(new Event('input'))
    }
    const click = (id: string) => document.getElementById(id)!.click()
    try {
      click('audio')
      set('playhead', 1.375)
      click('play')
      set('playhead', 3.5)
      click('play')
      click('loop')
      set('zoom', 2)
      set('coarseness', 0.9)
      click('audio')
      const buffers = sources.map((source) => source.buffer)
      return {
        offsets,
        loops: sources.map((source) => source.loop),
        reused: buffers[0] === buffers[1] && buffers[1] === buffers[2],
        changed: buffers[2] !== buffers[3],
      }
    } finally {
      AudioBufferSourceNode.prototype.start = start
    }
  })
  expect(requests).toHaveLength(0)
  expect(result.offsets).toEqual([1.375, 3.5, 3.5, 3.5])
  expect(result.loops).toEqual([true, false, false, false])
  expect(result.reused).toBe(true)
  expect(result.changed).toBe(true)
})
