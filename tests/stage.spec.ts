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
      const path = '/src/'
      const { loadWood }: typeof import('../src/stage/wood.ts') = await import(path + 'stage/wood.ts')
      await loadWood()
      const { createStage, artifacts, left, top }: typeof import('../src/stage/stage.ts') = await import(
        path + 'stage/stage.ts'
      )
      const { bowl, frameWidth, frameHeight }: typeof import('../src/tools/film.ts') = await import(
        path + 'tools/film.ts'
      )
      const { width, height }: typeof import('../src/sand/sand.ts') = await import(path + 'sand/sand.ts')
      const canvas = document.querySelector('canvas')!
      canvas.width = frameWidth
      canvas.height = frameHeight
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
      const object = () => hash(frameWidth - 600, 0, 600, top)
      const full = supply()
      const foot = hash(0, frameHeight - 280, frameWidth, 280)
      const glass = c.getImageData(left, top, width, height).data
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
        repeatable &&=
          object() === before && full === supply() && foot === hash(0, frameHeight - 280, frameWidth, 280)
      }
      c.save()
      c.scale(0.5, 0.5)
      stage.draw(c, 1, 'none', 0)
      c.restore()
      const scaled = c
        .getImageData(left / 2, top / 2, width / 2, height / 2)
        .data.every((v, i) => v === glass[i % 4])
      const rim = () => hash(left + 100, top + height + 4, width - 200, 42)
      const walnut = rim()
      stage.draw(c, 1, 'none', 0, 'river', 'morning', 'brass')
      const newTray = rim() !== walnut && foot === hash(0, frameHeight - 280, frameWidth, 280)
      stage.draw(c, 1, 'none', 0, 'river', 'rain', 'brass')
      const newSetting = foot !== hash(0, frameHeight - 280, frameWidth, 280)
      stage.draw(c, 1, 'none', 0)
      repeatable &&= rim() === walnut && foot === hash(0, frameHeight - 280, frameWidth, 280)
      const { bowlAt, order, fullBowls }: typeof import('../src/tools/reservoir.ts') = await import(path + 'tools/reservoir.ts')
      const dishes = (river: number, angle = 0) => {
        stage.draw(c, 1, 'none', 0, 'river', 'morning', 'walnut', { levels: { ...fullBowls(), river }, angle })
        return order.map(k => bowlAt(k)).map(({ x, y }) => hash(left + x - 42, top + y - 42, 84, 84))
      }
      const filled = dishes(0), used = dishes(0.7)
      const separate = new Set(filled).size === 10 &&
        filled.every((value, i) => (value !== used[i]) === (order[i] === 'river')) &&
        dishes(0, Math.PI / 5).every((value, i) => value !== filled[i])
      repeatable &&= dishes(0).every((value, i) => value === filled[i])
      stage.draw(c, 1, 'none', 0)
      repeatable &&= supply() === full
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
        separate,
        live: !!live,
        newSetting,
        newTray,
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
      left: 76,
      top: 620,
      separate: true,
      live: backend === 'WebGL2',
      newSetting: true,
      newTray: true,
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
