import * as T from 'three'
import type { CreateEngine } from '../contract.ts'
import { lens } from '../lens.ts'
import flow from './flow.glsl?raw'

const bedVertex =
  flow +
  `
  varying vec3 world;
  varying vec3 field;
  void main(){
    float x=uv.y*(4.+uv.y*13.);
    float az=uv.x*TAU+winding(x);
    float arrival=seconds+head(x);
    float f=layers(az,arrival);
    world=shape(x,az,f);
    field=vec3(x,az,arrival);
    gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
  }
`
const bedFragment =
  flow +
  `
  varying vec3 world;
  varying vec3 field;
  float hash(vec2 p){
    vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
    q+=dot(q,q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
  }
  void main(){
    float x=field.x;
    vec2 grid=vec2(round(1430./scale),round(230./scale));
    vec2 cell=floor(grid*vec2(field.y/TAU,field.z));
    float hue=hash(mod(cell,grid*vec2(1.,period)));
    float f=layers(field.y,field.z)+.22*(hue-.5);
    vec3 n=normalize(cross(dFdx(world),dFdy(world)));
    float grit=.52+.83*hue+.24*pow(hue,8.);
    gl_FragColor=vec4(grit*shade(n,f,x,world),1.);
  }
`

const grainVertex =
  flow +
  `
  uniform float pixels;
  varying vec3 colour;
  varying float spec;
  varying vec2 key;
  void main(){
    float az=position.x*TAU;
    float grain=position.z;
    float salt=fract(47.29*position.z+28.1*position.y);
    // Negative head times are grains already in free fall.
    float window=period/max(1.,floor(period/4.));
    float q=window*fract(position.y-seconds/window)-.63;
    float x=(sqrt(.1681+.14*max(0.,q))-.41)/.07;
    float arrival=seconds+q;
    float f=layers(az,arrival);
    vec3 p=shape(x,az,f);
    vec3 dx=shape(x+.004,az,layers(az,seconds+head(x+.004)))-p;
    vec3 da=shape(x,az+.004,layers(az+.004,arrival))-p;
    vec3 n=normalize(cross(dx,da));
    float size=(.009+.01*grain)*(1.-smoothstep(2.85,3.33,q));
    if(size<.001){gl_Position=vec4(2.,2.,2.,1.);return;}
    float brightness=1.;
    if(q<0.){
      float t=-q;
      float a=az+t*(2.18+.47*grain);
      float r=lip+rim(az)-t*(.48+.65*salt);
      p=vec3(sin(a)*r,p.y-t*(1.12+1.6*grain+8.6*t),cos(a)*r);
      n=normalize(vec3(-sin(a),.25,-cos(a)));
      brightness=(1.-smoothstep(.015,.29,t))*(.85+.8*salt);
    }else{
      float hop=pow(salt,11.)*abs(sin(27.*q+grain*TAU));
      p.y+=.003+.009*grain+.059*hop;
    }
    float phase=f+.22*(salt-.5)+pow(grain,18.)*.42;
    colour=shade(n,phase,x,p)*brightness*(.59+.73*salt+.19*grain);
    vec4 camera=viewMatrix*vec4(p,1.);
    gl_Position=projectionMatrix*camera;
    gl_PointSize=clamp(size*scale*pixels/(-camera.z),1.,18.);
    key=normalize((viewMatrix*vec4(lightDir,0.)).xy);
    spec=pow(grain,31.)*(.54+.46*cos(grain*TAU+31.*q))*brightness;
  }
`
const grainFragment = `
  varying vec3 colour;
  varying vec2 key;
  varying float spec;
  void main(){
    vec2 uv=(gl_PointCoord-.5)*vec2(2.,-2.);
    float r=dot(uv,uv);
    if(r>1.)discard;
    float facet=dot(uv,key);
    float lum=.76+.42*sqrt(1.-r)+.37*facet;
    gl_FragColor=vec4(colour*lum+spec*smoothstep(.34,.71,facet)*vec3(1.2,1.07,.81),1.);
  }
`

export const createVortex: CreateEngine = async (canvas) => {
  const { width, height } = canvas
  const renderer = new T.WebGLRenderer({ canvas, alpha: false, powerPreference: 'high-performance' })
  renderer.setSize(width, height, false)
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 0.97
  const optics = lens(renderer, width, height)
  const scene = new T.Scene()
  scene.background = new T.Color('#0a0511')
  const eye = new T.PerspectiveCamera(50, width / height, 0.1, 40)
  const uniforms = {
    seconds: { value: 0 },
    period: { value: 8 },
    arms: { value: 4 },
    cycles: { value: 3 },
    depth: { value: 0.8 },
    scale: { value: 1 },
    pixels: { value: height },
    strength: { value: 1 },
    seed: { value: 0 },
    sand: { value: new T.Color() },
    accent: { value: new T.Color() },
    lightDir: { value: new T.Vector3() },
  }
  const bed = new T.Mesh(
    new T.PlaneGeometry(1, 1, 456, 288),
    new T.ShaderMaterial({
      uniforms,
      vertexShader: bedVertex,
      fragmentShader: bedFragment,
      side: T.DoubleSide,
    }),
  )
  bed.frustumCulled = false
  scene.add(bed)

  let state = 771
  const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296
  const data = Float32Array.from({ length: 3 * (width <= 300 ? 88000 : 535000) }, random)
  const grains = new T.Points(
    new T.BufferGeometry(),
    new T.ShaderMaterial({
      uniforms,
      vertexShader: grainVertex,
      fragmentShader: grainFragment,
    }),
  )
  grains.geometry.setAttribute('position', new T.BufferAttribute(data, 3))
  grains.frustumCulled = false
  scene.add(grains)
  const tau = 2 * Math.PI
  return {
    name: 'Three.js · Vortex',
    grains: 0,
    async render(shot, seconds, interval = 0) {
      uniforms.sand.value.set(shot.sand)
      uniforms.accent.value.set(shot.accent)
      uniforms.period.value = shot.duration
      uniforms.strength.value = shot.mix
      uniforms.arms.value = shot.teeth
      uniforms.depth.value = shot.depth
      uniforms.cycles.value = shot.turns
      uniforms.seed.value = (shot.seed * 0.27) % tau
      uniforms.scale.value = 0.73 + shot.coarseness
      const az = (shot.light * tau) / 360
      uniforms.lightDir.value.set(Math.sin(az), 0.73, Math.cos(az)).normalize()
      const samples = interval ? 4 : 1
      for (let i = 0; i < samples; i++) {
        const t = T.MathUtils.euclideanModulo(
          seconds + interval * 0.32 * ((i + 0.5) / samples - 0.5),
          shot.duration,
        )
        uniforms.seconds.value = t
        const phase = (t * tau) / shot.duration
        const distance = 10.3 + 1.13 * Math.cos(phase)
        const elevation = 1.24 + 0.22 * Math.sin(phase)
        const angle = 0.38 * Math.sin(phase - 0.73)
        const aim = -0.58
        const orbit = distance * Math.cos(elevation)
        eye.position.set(orbit * Math.sin(angle), distance * Math.sin(elevation) + aim, orbit * Math.cos(angle))
        eye.lookAt(0, aim, 0)
        eye.fov =
          (2 * Math.atan(2.92 / (Math.min(1, eye.aspect) * 10 * Math.pow(shot.zoom, 0.62))) * 180) / Math.PI
        eye.updateProjectionMatrix()
        uniforms.pixels.value = height * eye.projectionMatrix.elements[5] * 0.5
        optics.render(scene, eye, distance - 0.32, i, samples)
      }
    },
    dispose() {
      for (const o of [bed, grains]) {
        o.geometry.dispose()
        o.material.dispose()
      }
      optics.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}
