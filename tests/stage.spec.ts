import { expect, test } from '@playwright/test'

for (const backend of ['WebGL2', 'Canvas']) {
  test(`Lightbox ${backend} stage stays registered and seeks independently of previous frames`, async ({
    page,
  }) => {
    // Isolate the stage from the hand and the grain solver's GPU contexts.
    await page.route('**/stage-test', (route) =>
      route.fulfill({ contentType: 'text/html', body: '<canvas></canvas>' }),
    )
    await page.goto('/stage-test')
    const result = await page.evaluate(async (backend) => {
      const path = '/src/lightbox/'
      const { createStage, artifacts, left, top }: typeof import('../src/lightbox/stage.ts') = await import(
        path + 'stage.ts'
      )
      const { bowl }: typeof import('../src/lightbox/film.ts') = await import(path + 'film.ts')
      const canvas = document.querySelector('canvas')!
      canvas.width = 1080
      canvas.height = 1920
      const c = canvas.getContext('2d', { willReadFrequently: true })!
      const contexts: WebGL2RenderingContext[] = []
      const original = HTMLCanvasElement.prototype.getContext
      Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
        value(this: HTMLCanvasElement, kind: string, options?: object) {
          if (backend === 'Canvas' && kind === 'webgl2') return null
          const context = Reflect.apply(original, this, [kind, options])
          if (kind === 'webgl2' && context) contexts.push(context as WebGL2RenderingContext)
          return context
        },
      })
      const stage = createStage()
      function hash(x: number, y: number, w: number, h: number) {
        const rgba = c.getImageData(x, y, w, h).data
        let value = 0
        for (const channel of rgba) value = Math.imul(value ^ channel, 16777619)
        return value
      }
      const values = Object.keys(artifacts) as (keyof typeof artifacts)[]
      const props = []
      let repeatable = true,
        animated = true,
        independent = true
      stage.draw(c, 0, 'none', 0)
      const supply = () => hash(bowl.x - 65, bowl.y - 60, 130, 125)
      const object = () => hash(480, 0, 600, top)
      const full = supply()
      const foot = hash(0, 1640, 1080, 280)
      const glass = c.getImageData(left, top, 924, 1360).data
      const clear = glass[3] === 255 && glass.every((v, i) => v === glass[i % 4])
      for (const prop of values) {
        stage.draw(c, 2.1, prop, 0)
        const before = object()
        props.push(before)
        independent &&= full === supply()
        stage.draw(c, 3.25, prop, 0)
        animated &&= (object() !== before) === (prop !== 'none')
        stage.draw(c, 2.1, prop, 0)
        repeatable &&= object() === before
        stage.draw(c, 2.1, prop, 1)
        independent &&= object() === before && full !== supply()
        stage.draw(c, 4, prop === 'none' ? 'candle' : 'none', 0.5)
        stage.draw(c, 2.1, prop, 0)
        repeatable &&= object() === before && full === supply() && foot === hash(0, 1640, 1080, 280)
      }
      c.save()
      c.scale(0.5, 0.5)
      stage.draw(c, 1, 'none', 0)
      c.restore()
      const scaled = c.getImageData(39, 140, 462, 680).data.every((v, i) => v === glass[i % 4])
      const context = contexts[0]
      const live = context && !context.isContextLost()
      context?.getExtension('WEBGL_lose_context')?.loseContext()
      stage.draw(c, 1, 'tea', 0.7)
      const hot = object()
      const hollow = supply()
      stage.draw(c, 1, 'none', 0)
      const recovered = object() !== hot && supply() !== hollow
      stage.dispose()
      return {
        left,
        top,
        live: !!live,
        clear,
        scaled,
        animated,
        independent,
        repeatable,
        recovered,
        unique: new Set(props).size === values.length,
      }
    }, backend)
    expect(result).toEqual({
      left: 78,
      top: 280,
      live: backend === 'WebGL2',
      clear: true,
      scaled: true,
      animated: true,
      independent: true,
      repeatable: true,
      recovered: true,
      unique: true,
    })
  })
}
