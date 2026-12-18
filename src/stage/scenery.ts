import {
  DataTexture,
  EquirectangularReflectionMapping,
  LinearFilter,
  LinearMipmapLinearFilter,
  NoColorSpace,
  PMREMGenerator,
  RepeatWrapping,
  SRGBColorSpace,
  Texture,
  type WebGLRenderer,
} from 'three'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import type { Setting } from '../tools/film.ts'

// Each setting stands in a photographed room. The light probe lights and
// reflects in every material, the backplate is the room seen behind the
// table and the desk is scanned wood. See public/lightbox/credits.md.
export interface Grade {
  // Added to the shadows, multiplied into the highlights and the power
  // applied after both, per channel, in display colours.
  lift: [number, number, number]
  gain: [number, number, number]
  gamma: [number, number, number]
  saturation: number
}
export interface Look {
  exposure: number
  // Strength of the photographed room in lighting and reflections.
  environment: number
  // Brightness of the room behind the table.
  background: number
  // Turn the room around the table, in degrees, so a window or a lamp
  // stands behind it.
  yaw: number
  // Real size of one tile of the desk texture, in millimetres.
  deskSize: number
  deskTint: [number, number, number]
  deskRoughness: number
  grade: Grade
  bloom: { threshold: number; strength: number }
  // Room light falling on the top of the sand.
  sandLight: [number, number, number]
  // Brightness of the lit pane against the room.
  pane: number
}

export const looks: Record<Setting, Look> = {
  morning: {
    exposure: 0.86,
    environment: 0.5,
    background: 0.9,
    yaw: 0,
    deskSize: 1830,
    deskTint: [0.78, 0.68, 0.58],
    deskRoughness: 1.35,
    grade: { lift: [0.012, 0.008, 0.002], gain: [1.02, 1.0, 0.95], gamma: [1, 1, 1.03], saturation: 1.02 },
    bloom: { threshold: 0.86, strength: 0.32 },
    sandLight: [0.14, 0.11, 0.08],
    pane: 0.96,
  },
  rain: {
    exposure: 0.92,
    environment: 0.8,
    background: 0.82,
    yaw: 180,
    deskSize: 1500,
    deskTint: [0.92, 0.95, 1.0],
    deskRoughness: 0.9,
    grade: { lift: [0.0, 0.008, 0.018], gain: [0.96, 0.99, 1.04], gamma: [1.03, 1, 0.97], saturation: 0.9 },
    bloom: { threshold: 0.86, strength: 0.34 },
    sandLight: [0.07, 0.08, 0.095],
    pane: 0.92,
  },
  studio: {
    exposure: 0.95,
    environment: 0.45,
    background: 0.42,
    yaw: 180,
    deskSize: 1500,
    deskTint: [0.9, 0.82, 0.74],
    deskRoughness: 0.85,
    grade: { lift: [0.01, 0.004, 0.0], gain: [1.04, 0.98, 0.9], gamma: [0.98, 1, 1.06], saturation: 0.9 },
    bloom: { threshold: 0.84, strength: 0.4 },
    sandLight: [0.04, 0.025, 0.012],
    pane: 0.98,
  },
}

const settings: Setting[] = ['morning', 'rain', 'studio']
type Files = { probe: ReturnType<HDRLoader['parse']>; backplate: HTMLImageElement; desk: HTMLImageElement[] }
const files: Partial<Record<Setting, Files>> = {}
const pending = new Map<Setting, Promise<boolean>>()

async function image(url: string) {
  const picture = new Image()
  picture.decoding = 'async'
  picture.src = url
  await picture.decode()
  return picture
}

function loadRoom(setting: Setting): Promise<boolean> {
  const existing = pending.get(setting)
  if (existing) return existing
  const job = (async () => {
    try {
      const base = import.meta.env.BASE_URL + 'lightbox/scenes/'
      const loader = new HDRLoader()
      const [buffer, backplate, ...desk] = await Promise.all([
        fetch(base + setting + '.hdr').then((r) => {
          if (!r.ok) throw Error('Missing light probe')
          return r.arrayBuffer()
        }),
        image(base + setting + '.jpg'),
        ...['diffuse', 'normal', 'rough'].map((map) => image(`${base}${setting}-desk-${map}.jpg`)),
      ])
      files[setting] = { probe: loader.parse(buffer), backplate, desk }
      return true
    } catch {
      delete files[setting]
      return false
    }
  })()
  pending.set(setting, job)
  return job
}

// Fetch and decode a room once per page (or all rooms when none is named).
// Preview and export share the decoded files. Resolves false when files are
// missing, and the set keeps its own painted room.
export function loadScenery(setting?: Setting): Promise<boolean> {
  if (setting) return loadRoom(setting)
  return Promise.all(settings.map(loadRoom)).then((results) => results.every(Boolean))
}

export type Room = NonNullable<ReturnType<ReturnType<typeof rooms>['get']>>
// GPU resources for the rooms, made for one renderer the first time each
// setting is shown.
export function rooms(renderer: WebGLRenderer) {
  const pmrem = new PMREMGenerator(renderer)
  const made = new Map<Setting, ReturnType<typeof make>>()
  function make(setting: Setting, source: Files) {
    const { probe } = source
    const equirect = new DataTexture(probe.data, probe.width, probe.height, undefined, probe.type)
    equirect.mapping = EquirectangularReflectionMapping
    equirect.colorSpace = NoColorSpace
    equirect.minFilter = equirect.magFilter = LinearFilter
    equirect.generateMipmaps = false
    equirect.flipY = true
    equirect.needsUpdate = true
    const environment = pmrem.fromEquirectangular(equirect).texture
    equirect.dispose()
    const background = new Texture(source.backplate)
    background.mapping = EquirectangularReflectionMapping
    background.colorSpace = SRGBColorSpace
    background.anisotropy = 4
    background.needsUpdate = true
    const [map, normalMap, roughnessMap] = source.desk.map((picture, i) => {
      const t = new Texture(picture)
      t.wrapS = t.wrapT = RepeatWrapping
      t.colorSpace = i ? NoColorSpace : SRGBColorSpace
      t.minFilter = LinearMipmapLinearFilter
      t.anisotropy = renderer.capabilities.getMaxAnisotropy()
      t.needsUpdate = true
      return t
    })
    return { environment, background, desk: { map, normalMap, roughnessMap }, look: looks[setting] }
  }
  function get(setting: Setting) {
    const source = files?.[setting]
    if (!source) return
    let room = made.get(setting)
    if (!room) made.set(setting, (room = make(setting, source)))
    return room
  }
  function dispose() {
    for (const room of made.values()) {
      room.environment.dispose()
      room.background.dispose()
      for (const t of Object.values(room.desk)) t.dispose()
    }
    made.clear()
    pmrem.dispose()
  }
  return { get, dispose }
}
