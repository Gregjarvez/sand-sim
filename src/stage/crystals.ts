import type { Backlight } from '../sand/backlight.ts'
import { DataTexture, FloatType, RGBAFormat, type CanvasTexture, ShaderMaterial, Vector3, Vector4 } from 'three'
import type { Material } from '../sand/material.ts'
import type { PivotPath } from '../robot/pivot.ts'
import { cell } from '../sand/pour.ts'
import { banks, layerOrder, mineral } from '../sand/mineral.ts'
import { height, width } from '../sand/sand.ts'

// The solver integrates a whole column into one lit texel. Resolve its
// surface at camera resolution, in glass coordinates so the facets stay
// put through a pan. The same shader serves both grain solvers.
// How much of the room's light the top of each sand reflects.
const albedo: Record<Material, [number, number, number]> = {
  quartz: [0.78, 0.7, 0.58],
  river: [0.62, 0.47, 0.33],
  basalt: [0.3, 0.29, 0.3],
  ivory: [0.9, 0.82, 0.67], marble: [0.94, 0.93, 0.91], desert: [0.82, 0.49, 0.31],
  coral: [0.9, 0.59, 0.53], garnet: [0.55, 0.21, 0.19], gravel: [0.53, 0.46, 0.42],
  starry: [0.18, 0.19, 0.29],
}

export function crystals(map: CanvasTexture) {
  const counts = new DataTexture(null, width / cell, banks * height / cell, RGBAFormat, FloatType)
  const uniforms = {
    counts: { value: counts },
    mixed: { value: false },
    pitches: { value: layerOrder.map(k => mineral[k].pitch) },
    glints: { value: layerOrder.map(k => mineral[k].sparkle) },
    tints: { value: layerOrder.map(k => new Vector3(...mineral[k].facet)) },
    colours: { value: layerOrder.map(k => new Vector3(...albedo[k])) },
    bed: { value: map },
    impact: { value: new Vector4(0, 0, 0, 0) },
    tint: { value: new Vector3() },
    blue: { value: 1 },
    pitch: { value: 1 },
    sparkle: { value: 1 },
    // Room light reflected off the top of the sand, in display colours.
    ambient: { value: new Vector3() },
    albedo: { value: new Vector3() },
    // How bright the lamp reads against the room's exposure.
    gain: { value: 1 },
  }
  const material = new ShaderMaterial({
    uniforms,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    vertexShader: /* glsl */ `
      varying vec2 st;
      void main() {
        st = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 st;
      uniform sampler2D bed;
      uniform sampler2D counts;
      uniform bool mixed;
      uniform float pitches[${layerOrder.length}], glints[${layerOrder.length}];
      uniform vec3 tints[${layerOrder.length}], colours[${layerOrder.length}];
      uniform vec3 tint;
      uniform vec4 impact;
      uniform float pitch, sparkle, blue, gain;
      uniform vec3 ambient, albedo;
      const vec2 size = vec2(${width}., ${height}.);

      vec3 hash(vec2 cell) {
        vec3 v = fract(cell.xyx * vec3(.1031, .1030, .0973));
        v += dot(v, v.yxz + 33.33);
        return fract((v.xxy + v.yzz) * v.zyx);
      }
      // Smooth value noise, one random value per cell corner.
      float noise(vec2 g) {
        vec2 i = floor(g), f = fract(g);
        f = f * f * (3. - 2. * f);
        return mix(mix(hash(i).x, hash(i + vec2(1., 0.)).x, f.x),
          mix(hash(i + vec2(0., 1.)).x, hash(i + vec2(1.)).x, f.x), f.y);
      }
      void main() {
        vec3 colour = texture2D(bed, st).rgb;
        vec2 xy = st * size;
        vec3 localTint = tint, localAlbedo = albedo;
        float localPitch = pitch, localSparkle = sparkle;
        if (mixed) {
          vec4 mass[${banks}];
          float total = 0.;
          for (int j = 0; j < ${banks}; j++) {
            mass[j] = texture2D(counts, vec2(st.x, (float(j) + 1. - st.y) / ${banks}.));
            total += dot(mass[j], vec4(1.));
          }
          for (int i = 0; i < ${layerOrder.length}; i++) {
            float weight = mass[(i+1)/4][(i+1)%4] / max(1., total);
            localTint += weight * (tints[i] - tint);
            localAlbedo += weight * (colours[i] - albedo);
            localPitch += weight * (pitches[i] - pitch);
            localSparkle += weight * (glints[i] - sparkle);
          }
        }
        // Loose patches slip a few grain widths as the impulse reaches
        // them. Packed areas stay put. A short damped recoil follows.
        vec2 slip = vec2(0.);
        if (impact.w > 0.) {
          vec3 loose = hash(floor(xy / (5. * localPitch)));
          vec2 delta = xy - impact.xy;
          float radius = length(delta);
          float t = impact.z - radius / 6500. - .025 * loose.y;
          float phase = clamp(t / (.11 + .05 * loose.z), 0., 1.);
          float kick = sin(phase * 6.283185) * (1. - phase) * (1. - phase);
          float mobility = smoothstep(.63, .98, loose.x) * exp(-radius / 390.);
          slip = delta / max(radius, 1.) * (9. * impact.w * kick * mobility);
          colour = mix(colour, texture2D(bed, st - slip / size).rgb, .75);
        }
        vec2 p = xy / localPitch;
        vec2 span = vec2(length(dFdx(p)), length(dFdy(p)));
        p -= slip / localPitch;
        float footprint = mix(min(span.x, span.y), max(span.x, span.y), .68);
        // Fade to integrated transmission once the lens cannot resolve
        // a crystal. The rim also dims clear glass, independently of sand.
        vec2 edge = min(xy, size - xy);
        float gap = min(edge.x, edge.y);
        float detail = (1. - smoothstep(.33, 1.05, footprint)) * smoothstep(0., 18., gap);
        vec2 uv = vec2(st.x, 1. - st.y) - vec2(.46, .48);
        float lamp = 1.016 - .27 * dot(uv,uv) - .61 * exp(-gap / 6.) - .1 * exp(-gap / 44.);
        // Compare against the chosen lamp so amber light on clear
        // glass isn't mistaken for a layer of sand.
        float clearBlue = min(1., (blue + .034) * lamp);
        float cover = smoothstep(.055, .34, (clearBlue - colour.b) * (.776 / blue));
        if (detail * cover > .001) {
          // Overlapping, unequally sized crystals. Choose the highest
          // face, keeping the local coordinates of that particular grain.
          float best = 4.;
          vec2 face = vec2(0.);
          vec3 seed = vec3(0.);
          for (int y = -1; y <= 1; ++y) {
            for (int x = -1; x <= 1; ++x) {
              vec2 cell = floor(p) + vec2(x,y);
              vec3 h = hash(cell);
              vec2 q = (p - cell - .08 - .84 * h.xy) / (.37 + .38 * h.z);
              q.x += .58 * (h.y - .5) * q.y;
              vec2 cut = abs(q + vec2(q.y, -q.x) * (h.x - .5));
              float d = .6 * dot(q,q) + .4 * max(cut.x * cut.x, cut.y * cut.y);
              if (d < best) {
                best = d;
                face = q;
                seed = h;
              }
            }
          }
          vec3 salt = fract(seed * vec3(23.4, 41.7, 17.1));
          float rim = 1. - smoothstep(.55, 1.04, best);
          float slope = dot(face, vec2(-.74,.67));
          float cut = smoothstep(.08, .18, slope + .55 * (salt.y - .5));
          float flash = smoothstep(.88, 1., salt.z) * cut * localSparkle;
          float light = .81 + .66 * (salt.x - .5) + .28 * slope + .21 * cut;
          light += .17 * (hash(floor(xy * 8.)).x - .5);
          vec3 grit = colour * light + localTint * (.05 + .34 * flash);
          vec3 crystal = mix(colour * .64, grit, rim);
          colour = mix(colour, crystal, detail * cover);
        }
        // Below one crystal the sand still has structure: grains settle in
        // clumps a few crystals across, and the layer is never quite even,
        // so the lamp shows it mottled. Both are coarse enough to read on a
        // phone and survive video compression. They live in glass
        // coordinates so they stay put through a pan, and thin layers show
        // them most, where the lamp silhouettes the grains.
        if (cover > .001) {
          vec2 g = xy - slip;
          float across = footprint * localPitch;
          float thin = 4. * cover * (1. - cover);
          float clumps = smoothstep(.6, 1.3, 2.6 / across) * (1. - .5 * detail);
          float clump = noise(g / 2.6) - .5;
          float mottle = .65 * noise(g / 9.) + .35 * noise(g / 23. + 17.) - .5;
          float fleck = smoothstep(.95, .995, hash(floor(g / 2.6) + 71.).z) * localSparkle * clumps;
          colour *= 1. + cover * (clumps * clump * (.6 + .3 * thin) + mottle * (.4 + .3 * thin));
          colour += cover * fleck * (.08 * colour + .12 * localTint);
        }
        // The room lights the top of the sand as well as the lamp below.
        // Clear glass shows only the lamp.
        colour = colour * gain + cover * localAlbedo * ambient;
        // Roll the top tenth of each channel gently towards white so
        // turning the lamp past 100% still shows thin layers of sand.
        vec3 highlights = max(colour - .9, vec3(0.));
        colour -= highlights * highlights / (.1 + highlights);
        gl_FragColor = vec4(colour, 1.);
      }`,
  })
  function update(
    kind: Material, backlight: Backlight, room: [number, number, number] = [0, 0, 0],
    gain = 1, impact?: ReturnType<PivotPath['impact']>, composition?: Float32Array,
  ) {
    uniforms.mixed.value = !!composition
    if (composition) {
      counts.image.data = composition
      counts.needsUpdate = true
    }
    if (impact) uniforms.impact.value.set(impact.x, height - impact.y, impact.age, impact.strength)
    else uniforms.impact.value.w = 0
    uniforms.gain.value = gain
    uniforms.ambient.value.fromArray(room)
    uniforms.albedo.value.fromArray(albedo[kind])
    uniforms.blue.value = backlight[2] / 255
    uniforms.tint.value.fromArray(mineral[kind].facet)
    uniforms.pitch.value = mineral[kind].pitch
    uniforms.sparkle.value = mineral[kind].sparkle
  }
  return { material, update, dispose: () => counts.dispose() }
}
