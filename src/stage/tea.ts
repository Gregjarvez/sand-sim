import {
  CatmullRomCurve3,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  ShaderMaterial,
  TubeGeometry,
  Vector3,
} from 'three'
import { shiftDown, shiftRight } from '../tools/film.ts'
import { randomSource, surface } from '../sand/sand.ts'
import { contact, finish, texture, turn } from './model.ts'

export const teaX = 856 + shiftRight,
  teaY = 91 + shiftDown

// Deep amber in the well, thinning to honey at the meniscus. Tiny groups
// of bubbles stay pinned against the glaze where the tea was poured.
function infusion() {
  const rand = randomSource(3421)
  const c = surface(328, 328)
  c.scale(2, 2)
  const body = c.createRadialGradient(62, 72, 31, 82, 82, 82)
  body.addColorStop(0, '#2e170b')
  body.addColorStop(0.63, '#512812')
  body.addColorStop(0.87, '#925018')
  body.addColorStop(1, '#daa258')
  c.fillStyle = body
  c.fillRect(0, 0, 164, 164)
  // The broad, broken reflection of the same high window as the glaze.
  c.save()
  c.beginPath()
  c.arc(82, 82, 79, 0, Math.PI * 2)
  c.clip()
  c.translate(48, 29)
  c.rotate(-0.41)
  const reflection = c.createLinearGradient(0, -20, 8, 55)
  reflection.addColorStop(0, '#f8e5c42a')
  reflection.addColorStop(0.72, '#f2ead40e')
  reflection.addColorStop(1, '#fff5dc00')
  c.fillStyle = reflection
  c.filter = 'blur(3.2px)'
  for (const x of [-43, -11, 12]) c.fillRect(x, -26, x === -43 ? 28 : 20, 74)
  c.restore()
  for (let i = 0; i < 150; i++) {
    const a = (i % 3 ? 0.33 : 3.67) + (rand() - rand()) * 0.53
    const r = 77 + rand() * 3 - 4 * rand() ** 3
    const x = 82 + r * Math.cos(a),
      y = 82 + r * Math.sin(a)
    const size = 0.37 + 1.91 * rand() ** 3
    c.fillStyle = '#451906ca'
    c.beginPath()
    c.arc(x, y, size, 0, Math.PI * 2)
    c.fill()
    c.strokeStyle = '#fabb6d'
    c.lineWidth = 0.45
    c.stroke()
    c.fillStyle = '#fff5ce'
    c.fillRect(x - 0.54 * size, y - 0.55 * size, size * 0.57, size * 0.55)
  }
  return c.canvas
}
export const teaMap = infusion()

function vapour() {
  // Advect a pair of wisps through a curling cross-draught. Time is
  // absolute so rewinding or skipping frames never leaves stale vapour.
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { seconds: { value: 0 } },
    vertexShader: `
      varying vec2 st;
      void main(){
        st = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      varying vec2 st;
      uniform float seconds;
      float hash(vec2 p) {
        vec3 h = fract(p.xyx * vec3(.1031,.11369,.13787));
        h += dot(h, h.yzx + 19.19);
        return fract((h.x + h.y) * h.z);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = smoothstep(vec2(0.), vec2(1.), fract(p));
        return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),
                   mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);
      }
      void main(){
        vec2 p = vec2(st.x - .74, st.y - .17);
        float t = seconds * .51;
        float h = dot(p, vec2(-.61,.81));
        float drift = dot(p, vec2(.81,.61));
        vec2 q = vec2(5. * drift, h * 4. - t);
        float turn = noise(q * 1.7 + .19 * t) - .5;
        float fold = noise(q * 2.9 + turn * 2.2) - .5;
        float fine = noise(q * 6. + 1.7 * fold - turn) - .5;
        float u = drift + .09 * sin(11. * h - 2.9 * t) + .22 * turn + .08 * fold + .026 * fine;
        float wisp = exp(-490. * u*u) + .74 * exp(-260. * pow(abs(u+.15-.06*turn),2.));
        float density = smoothstep(0.,.21,h) * (1. - smoothstep(.24,.84,h));
        gl_FragColor = vec4(1.,.89,.77, .13 * density * wisp * (.86+.46*fold+.36*fine));
      }`,
  })
  const steam = new Mesh(new PlaneGeometry(232, 175), material)
  steam.position.set(-48, 34, 155)
  return steam
}

export function tea() {
  const group = new Group()
  group.position.set(teaX, -teaY, 0)
  contact(group, 127)
  const celadon = finish('#709c9e', 0.23, 0, 0.78)
  celadon.bumpScale = 0.17
  const porcelain = finish('#f3e1ba', 0.22, 0, 0.72)
  const foot = finish('#956442', 0.43)
  turn(
    group,
    [
      [70, 1],
      [91, 3],
      [114, 9],
      [125, 20],
      [128, 25],
      [127, 28],
      [125, 29],
      [121, 28],
      [118, 25],
      [109, 20],
      [97, 15],
      [81, 12],
      [61, 10],
      [0, 10],
    ],
    celadon,
    0.65,
  )
  turn(
    group,
    [
      [127, 28],
      [125, 29.3],
      [123, 29],
    ],
    foot,
    0.65,
  )
  const cup = new Group()
  cup.position.z = 10
  group.add(cup)
  contact(cup, 88, 0.84, 19)
  turn(
    cup,
    [
      [51, 1],
      [67, 14],
      [82, 43],
      [89, 68],
      [93, 86],
      [93, 94],
      [92, 96],
      [89, 98],
    ],
    celadon,
    0.54,
  )
  turn(
    cup,
    [
      [92, 96],
      [89, 98.2],
      [87, 98],
      [84, 96],
      [82, 91],
      [81, 81],
      [79, 67],
      [0, 10],
    ],
    porcelain,
    0.54,
  )
  turn(
    cup,
    [
      [93, 94],
      [92.8, 95.5],
      [92, 96],
    ],
    foot,
    0.54,
  )
  const curve = new CatmullRomCurve3([
    new Vector3(83, 24, 70),
    new Vector3(114, 30, 78),
    new Vector3(143, 14, 72),
    new Vector3(142, -12, 58),
    new Vector3(114, -32, 45),
    new Vector3(74, -26, 33),
  ])
  const ear = new Mesh(new TubeGeometry(curve, 40, 11, 16), celadon)
  ear.rotation.z = -0.39
  ear.receiveShadow = ear.castShadow = true
  cup.add(ear)
  const tea = turn(
    cup,
    [
      [83, 87],
      [82, 84],
      [80, 82],
      [76, 81.5],
      [0, 81.5],
    ],
    new MeshStandardMaterial({ map: texture(teaMap), roughness: 0.067 }),
  )
  const pos = tea.geometry.attributes.position
  for (let i = 0; i < pos.count; i++) {
    tea.geometry.attributes.uv.setXY(i, pos.getX(i) / 164 + 0.5, pos.getY(i) / 164 + 0.5)
  }
  const steam = vapour()
  group.add(steam)
  return {
    group,
    move: (t: number) => {
      steam.material.uniforms.seconds.value = t
    },
  }
}
