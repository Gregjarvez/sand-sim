import {
  AdditiveBlending,
  CatmullRomCurve3,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  PointLight,
  ShaderMaterial,
  SphereGeometry,
  TubeGeometry,
  Vector3,
} from 'three'
import { shiftDown, shiftRight } from '../tools/film.ts'
import { randomSource, surface } from '../sand/sand.ts'
import { contact, finish, texture, turn } from './model.ts'

export const candleX = 892 + shiftRight,
  candleY = 90 + shiftDown

export function flameAt(t: number) {
  const breeze = Math.sin(t * 2.3) + 0.36 * Math.sin(t * 6.1)
  const flutter = 0.53 * Math.sin(t * 11.6 + breeze) + 0.27 * Math.sin(16.7 * t) + 0.2 * Math.sin(25 * t)
  return { lean: 4.4 * breeze + 3 * flutter, strength: 1 + 0.086 * flutter + 0.024 * breeze }
}

function waxTexture() {
  // Wax is translucent at the lip and darker where the liquid pool
  // exposes the charred wick. Carry the colour continuously up the walls.
  const rand = randomSource(602)
  const wax = surface(148, 148)
  const honey = wax.createRadialGradient(68, 70, 3, 72, 75, 73)
  honey.addColorStop(0, '#78351b')
  honey.addColorStop(0.37, '#ad6330')
  honey.addColorStop(0.59, '#cf8641')
  honey.addColorStop(0.75, '#e3b976')
  honey.addColorStop(0.93, '#edc687')
  honey.addColorStop(1, '#b67540')
  wax.fillStyle = honey
  wax.fillRect(0, 0, 148, 148)
  for (let i = 0; i < 4500; i++) {
    wax.fillStyle = i < 26 ? '#4a200b96' : rand() < 0.5 ? '#fff5ce12' : '#6327090f'
    const area = i < 26 ? 34 : 148
    wax.fillRect(74 + area * (rand() - 0.5), 74 + area * (rand() - 0.5), 1.2, 1.2)
  }
  return wax.canvas
}
export const waxMap = waxTexture()

export function candle(light: PointLight) {
  const group = new Group()
  group.position.set(candleX, -candleY, 0)
  // Burnt down far enough for the tip of the flame to pass under the arm.
  group.scale.z = 0.9
  contact(group, 111)
  // A burnished brass drip pan, with a rolled edge and two turned grooves.
  const brass = finish('#c99c62', 0.35, 0.76)
  brass.bumpScale = 0.12
  turn(
    group,
    [
      [74, 1],
      [94, 2],
      [111, 13],
      [114, 16],
      [115, 19],
      [114, 21],
      [111, 22],
      [109, 20],
      [108, 17],
      [100, 13],
      [98, 12],
      [96, 13],
      [94, 11],
      [90, 10],
      [88, 11],
      [86, 9],
      [75, 6],
      [0, 6],
    ],
    brass,
    0.42,
  )
  const pillar = new Group()
  pillar.position.set(-4, -2, 6)
  group.add(pillar)
  contact(pillar, 71, 0.75, 9)
  const map = texture(waxMap)
  const beeswax = new MeshStandardMaterial({ map, bumpMap: map, bumpScale: 0.17, roughness: 0.43 })
  const body = turn(
    pillar,
    [
      [65, 0],
      [67, 3],
      [68, 55],
      [68, 72],
      [67, 79],
      [65, 82],
      [61, 84],
      [56, 83],
      [49, 79],
      [44, 71],
      [41, 65],
      [38, 63],
      [35, 62],
      [18, 62],
      [0, 62],
    ],
    beeswax,
  )
  // The flame has eaten further through one side of the wax wall.
  const { position: p, uv } = body.geometry.attributes
  for (let i = 0; i < p.count; i++) {
    const a = uv.getX(i) * 2 * Math.PI
    const slump = 12 * Math.sin(a + 1) + 5 * Math.cos(3 * a) + 2.2 * Math.sin(7 * a) + Math.cos(12 * a)
    const edge = Math.max(0, (p.getZ(i) - 62) / 22)
    const r = Math.hypot(p.getX(i), p.getY(i))
    const dr =
      (Math.sin(3 * a) - 0.7 * Math.cos(6 * a) + 0.28 * Math.sin(17 * a)) *
      (1 + 3.2 * Math.exp(-((r - 42) ** 2) / 153))
    const radius = r ? r + dr : 0
    p.setXYZ(i, radius * Math.sin(a), -radius * Math.cos(a), p.getZ(i) + slump * edge)
    uv.setXY(i, 0.5 + p.getX(i) / 148, 0.5 + p.getY(i) / 148)
  }
  body.geometry.computeVertexNormals()
  const drops = new MeshStandardMaterial({ color: '#deb579', roughness: 0.6 })
  for (const [x, y, r] of [
    [-58, -43, 6],
    [-60, -47, 4],
    [-68, -49, 2],
    [64, 16, 4],
  ]) {
    const bead = new Mesh(new SphereGeometry(r, 16, 8), drops)
    bead.scale.z = 0.52
    bead.position.set(x, y, 8)
    bead.castShadow = bead.receiveShadow = true
    group.add(bead)
  }
  const wick = new CatmullRomCurve3([new Vector3(-4, -10, 60), new Vector3(0, -2, 73), new Vector3(4, 4, 80)])
  pillar.add(new Mesh(new TubeGeometry(wick, 12, 2.2, 8), new MeshStandardMaterial({ color: '#27130b' })))

  // Bend the flame increasingly towards its tip. Looking down, the darker
  // foot still lets the curled end of the wick show through.
  const flame = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { lean: { value: 0 }, strength: { value: 1 } },
    vertexShader: `
      varying float h, side;
      uniform float lean, strength;
      void main() {
        vec3 p = position;
        h = p.z / 47.;
        side = p.x;
        p.x = 1.07 * p.x + (lean - 9.) * h * h + 2.7 * sin(3.75 * h);
        p.y += 35. * strength * h;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
      }`,
    fragmentShader: `
      varying float h, side;
      void main() {
        float center = 1. - smoothstep(.18, .93, abs(side) / (13. - h * 9.));
        float core = center * smoothstep(.10,.36,h) * (1. - smoothstep(.63,1.,h));
        vec3 c = mix(vec3(1.,.29,.011), vec3(1.,1.,.81), core);
        c = mix(vec3(.32,.31,.79), c, smoothstep(.09,.23,h));
        float alpha = smoothstep(.05,.23,h) * (1. - smoothstep(.7,1.,h)) * (.52 + .48 * center);
        gl_FragColor = vec4(c, alpha);
        #include <colorspace_fragment>
      }`,
  })
  const fire = turn(
    pillar,
    [
      [0, 0],
      [6, 4],
      [9, 10],
      [9.6, 16],
      [8, 24],
      [5, 33],
      [2, 42],
      [0, 47],
    ],
    flame,
  )
  fire.castShadow = fire.receiveShadow = false
  fire.position.set(3, 2, 76)
  const halo = surface(128, 128)
  const gradient = halo.createRadialGradient(64, 64, 0, 64, 64, 64)
  gradient.addColorStop(0, '#ffe77c96')
  gradient.addColorStop(0.13, '#ffa32066')
  gradient.addColorStop(0.4, '#ff771b32')
  gradient.addColorStop(1, '#ff3a0000')
  halo.fillStyle = gradient
  halo.fillRect(0, 0, 128, 128)
  const glow = new Mesh(
    new PlaneGeometry(206, 206),
    new MeshBasicMaterial({
      map: texture(halo.canvas),
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
    }),
  )
  glow.renderOrder = 1
  pillar.add(glow)

  function move(t: number) {
    const { lean, strength } = flameAt(t)
    flame.uniforms.lean.value = lean
    flame.uniforms.strength.value = strength
    glow.position.set(2 + lean * 0.38, 15 * strength, 135)
    glow.material.opacity = strength * 0.84
    light.position.set(candleX - 2, -candleY + 12, 101)
    light.intensity = 480 * strength
  }
  return { group, move }
}
