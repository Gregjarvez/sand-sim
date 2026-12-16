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
    await page.route('**/blank', (route) => route.fulfill({ contentType: 'text/html', body: '' }))
    await page.goto('/blank')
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
    const result = await page.evaluate(async (mono) => {
      const src = '/src/'
      const { encode }: typeof import('../src/export/index.ts') = await import(src + 'export/index.ts')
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
      let sourceImpact = 0
      function rms(track: Float32Array, start: number, end: number) {
        const slice = track.subarray(start * 48000, end * 48000)
        return Math.sqrt(slice.reduce((sum, s) => sum + s * s, 0) / slice.length)
      }
      async function soundtrack(seconds: number, trim: number) {
        calls.push([seconds, trim])
        const mix = lightboxAudio(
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
        const left = mix.getChannelData(0), right = mix.getChannelData(1)
        // Measure before the encoder folds channels in place for mono AAC.
        sourceImpact = rms(mono ? left.map((v, i) => (v + right[i]) / 2) : left, 0.45, 0.65)
        return [left, right]
      }
      const render = (audio: boolean) =>
        encode(
          { duration: 4.01, audio: audio ? soundtrack : undefined, width: 96, height: 96, fps: 30 },
          async (canvas) => ({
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
        return rms(decoded.getChannelData(channel), start, end)
      }
      return {
        calls,
        duration: decoded.duration,
        channels: decoded.numberOfChannels,
        sourceImpact,
        impact: level(0.45, 0.65),
        gap: level(0.95, 1.35),
        line: level(1.7, 2.42),
        farSide: level(1.7, 2.42, decoded.numberOfChannels - 1),
        hold: level(3, 3.8),
      }
    }, monoOnly)
    expect(result.calls).toEqual([[4, 2048]])
    expect(result.channels).toBe(monoOnly ? 1 : 2)
    if (!monoOnly) expect(result.line).toBeGreaterThan(1.2 * result.farSide)
    expect(result.duration).toBeCloseTo(4, 1)
    expect(result.sourceImpact).toBeCloseTo(0.00094, 4)
    expect(result.impact / result.sourceImpact).toBeGreaterThan(0.9)
    expect(result.impact / result.sourceImpact).toBeLessThan(1.1)
    expect(result.line).toBeGreaterThan(0.001)
    expect(result.line).toBeLessThan(0.006)
    expect(result.gap).toBeLessThan(0.001)
    expect(result.hold).toBeLessThan(0.001)
  })
}
