import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { Ray, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { gestures } from '../src/lightbox/gesture.ts'
import { forearm, scale, upperArm } from '../src/lightbox/handRig.ts'
import { handSurface } from '../src/lightbox/handSurface.ts'
import { mound } from '../src/lightbox/bowl.ts'
import { bowl } from '../src/lightbox/film.ts'
import { bowlProgress, pickupLoad, release, stream, streamDuration, timeline } from '../src/lightbox/prelude.ts'
import { height, width } from '../src/lightbox/sand.ts'

// Exercise the shipped mesh without a DOM, WebGL, a clock or pose history.
const data = await readFile(new URL('../public/lightbox/right.glb', import.meta.url))
const { scene } = await new GLTFLoader().parseAsync(
  data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
  '',
)
scene.updateMatrixWorld()
const source = scene.getObjectByName('r_handMeshNode')
const rest = source.skeleton.bones.map((b) => b.getWorldPosition(new Vector3()).multiplyScalar(1000))
const rig = handSurface(source)
const tap = (x, y, radius = 7, tool = 'finger') => ({ points: [[x, y]], radius, tool })
const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-6, `${x} != ${y}`)

function target(pose, wrist, local) {
  near((local.x + wrist.x) * scale, pose.x)
  near(-(local.y + wrist.y) * scale, pose.y)
}

// Test the skin itself. A good joint position alone cannot tell us if
// a mark is between two fingers, or if a stream is hidden by the thumb.
function skinHeight(pose, wrist, dx = 0, dy = 0) {
  const origin = new Vector3(pose.x / scale - wrist.x + dx, -pose.y / scale - wrist.y + dy, -wrist.z)
  const ray = new Ray(origin, new Vector3(0, 0, 1))
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3(),
    hit = new Vector3()
  const { indices, posed } = rig
  let height = Infinity
  for (let i = 0; i < indices.length; i += 3) {
    a.fromArray(posed, 3 * indices[i])
    b.fromArray(posed, 3 * indices[i + 1])
    c.fromArray(posed, 3 * indices[i + 2])
    if (ray.intersectTriangle(a, b, c, false, hit)) height = Math.min(height, hit.z + wrist.z)
  }
  return height
}

test('reach keeps both arm bones and every phalanx rigid out to the bowl and corners', () => {
  for (const [x, y] of [
    [94, -212],
    [0, 0],
    [924, 0],
    [462, 680],
    [0, 1360],
    [924, 1360],
  ]) {
    for (const radius of [7, 45, 96]) {
      const pose = gestures([tap(x, y, radius)]).pose(0)
      if (y < 0) pose.scoop = { blend: 1, curl: 1, tip: 0 }
      const { wrist, elbow, shoulder, joints } = rig.update(pose)
      near(wrist.distanceTo(elbow), forearm)
      near(elbow.distanceTo(shoulder), upperArm)
      assert.ok(elbow.x > wrist.x && elbow.z > 40)
      assert.ok(wrist.distanceTo(shoulder) < forearm + upperArm - 2)
      for (let i = 1; i < joints.length; i++) {
        const parent = i % 5 ? i - 1 : 0
        near(joints[i].distanceTo(joints[parent]), rest[i].distanceTo(rest[parent]))
      }
      // The final ring of the upper arm must be out of shot.
      for (let i = 0; i < rig.skin.length; i += 3) {
        if (rig.skin[i + 1] > -574) continue
        assert.ok((wrist.x + rig.posed[i]) * scale > 1002 || -(wrist.y + rig.posed[i + 1]) * scale > 1640)
      }
    }
  }
})

test('the shoulder follows a long reach up the glass and leans down towards it', () => {
  for (const radius of [7, 80]) {
    const reach = (y) => rig.solve(gestures([tap(0, y, radius)]).pose(0))
    const near = reach(1150)
    const far = reach(0)
    assert.ok(far.shoulder.y > near.shoulder.y + 100)
    assert.ok(far.shoulder.z < near.shoulder.z - 35)
    assert.ok(far.elbow.y > near.elbow.y)
  }
})

test('the drawing pad stays on the sampled mark across changes of width and grip', () => {
  const motion = gestures([
    {
      ...tap(0, 0),
      points: [
        [0, 0],
        [55, 40, 0.6],
        [76, 55],
      ],
    },
    tap(76, 55, 32, 'palm'),
    tap(310, 120, 46, 'blend'),
    {
      ...tap(0, 0, 96, 'palm'),
      points: [
        [900, 1200],
        [851, 1240, 0.1],
      ],
    },
    tap(452, 640),
  ])
  for (const sample of motion.samples) {
    const pose = motion.pose(sample.t)
    assert.equal(pose.lift, 0)
    assert.deepEqual([pose.x, pose.y], [sample.x, sample.y])
    const { wrist, index, heel } = rig.update(pose)
    const pad = pose.palm ? heel : index
    target(pose, wrist, pad)
    near(wrist.z + pad.z, 0)
    assert.ok(skinHeight(pose, wrist) < 2)
  }
})

test('short hatching uses the index joints while the wrist and elbow remain steadier', () => {
  const points = Array.from({ length: 31 }, (_, i) => [390 + (i % 2 ? 13 : -13), 420])
  const motion = gestures([{ points, radius: 6, tool: 'finger' }])
  const positions = []
  for (let t = 0.5; t < motion.samples.at(-1).t - 0.5; t += 1 / 120) {
    const pose = motion.pose(t)
    const { wrist, elbow, rotations } = rig.solve(pose)
    positions.push([pose.x, wrist.x * scale, elbow.x * scale, rotations[7].angleTo(rotations[6])])
  }
  function span(i) {
    const values = positions.map((p) => p[i])
    return Math.max(...values) - Math.min(...values)
  }
  assert.ok(span(0) > 20 && span(3) > 0.08)
  assert.ok(span(1) < span(0) * 0.4)
  assert.ok(span(2) < span(0) * 0.4)
})

test('a same-place tool change lifts the curled fingers clear and is continuous in both directions', () => {
  const dot = tap(380, 440)
  const motion = gestures([dot, tap(380, 440, 76, 'palm'), dot])
  let previous
  for (let t = 0; t <= motion.samples.at(-1).t; t += 1 / 120) {
    const pose = motion.pose(t)
    const { wrist, elbow } = rig.update(pose)
    if (previous) {
      assert.ok(wrist.distanceTo(previous.wrist) < 9)
      assert.ok(elbow.distanceTo(previous.elbow) < 9)
    }
    if (pose.lift > 0.22) {
      for (let i = 2; i < rig.posed.length; i += 3) assert.ok(rig.posed[i] + wrist.z > 5)
    }
    previous = { wrist, elbow }
  }
})

test('the scoop closes around a visible opening at the exact requested glass coordinate', () => {
  const pose = gestures([tap(94, -212)]).pose(0)
  for (const tip of [0, 0.5, 1]) {
    let open
    for (const curl of [0, 0.4, 0.7, 0.85, 0.925, 1]) {
      const cup = { ...pose, lift: 0.7, scoop: { blend: 1, curl, tip } }
      const { mouth, thumb, wrist, joints } = rig.update(cup)
      target(cup, wrist, mouth)
      if (!curl) open = thumb.distanceTo(joints[9])
      if (curl === 1) assert.ok(thumb.distanceTo(joints[9]) < open * 0.4)
      for (const [dx, dy] of [
        [0, 0],
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        assert.equal(skinHeight(cup, wrist, dx, dy), Infinity)
      }
    }
  }
})

test('the moving aperture follows the launch point in three dimensions through every throw', () => {
  const take = timeline(gestures([tap(60, 170)]), true)
  for (let i = 0; i <= 240; i++) {
    const u = i / 240
    const pose = take.pose(release + u * streamDuration)
    const { mouth, wrist, elbow, shoulder } = rig.solve(pose)
    const grain = stream(u)
    target(grain, wrist, mouth)
    near((wrist.z + mouth.z) * scale, grain.z)
    near(0.5 * 9810 * grain.fall ** 2, grain.z / scale)
    near(wrist.distanceTo(elbow), forearm)
    near(elbow.distanceTo(shoulder), upperArm)
  }
})

test('a pickup enters the mound, clears the pottery and sounds only around the actual contact', () => {
  const take = timeline(gestures([]), true)
  let depth = 0,
    contact = 0
  for (let frame = 60; frame < 196; frame++) {
    const t = frame / 120
    const { wrist } = rig.update(take.pose(t))
    const removed = bowlProgress(t)
    let deepest = 0
    for (let i = 0; i < rig.posed.length; i += 3) {
      const x = (1080 - width) / 2 - bowl.x + (wrist.x + rig.posed[i]) * scale
      const y = bowl.y - (1920 - height) / 2 + (wrist.y + rig.posed[i + 1]) * scale
      const z = (wrist.z + rig.posed[i + 2]) * scale
      const radius = Math.hypot(x, y)
      if (radius > 130 && radius < bowl.radius) assert.ok(z > 67, `intersection with the rim at ${t}s`)
      if (radius <= 130) {
        assert.ok(z > 10, `intersection with the bowl floor at ${t}s`)
        deepest = Math.max(deepest, mound(x, y, removed) - z)
      }
    }
    depth = Math.max(depth, deepest)
    if (deepest > 0) contact++
    if (deepest > 4) assert.ok(pickupLoad(t) > 0)
    if (pickupLoad(t) > 0.75) assert.ok(deepest > 0)
  }
  assert.ok(contact > 28 && contact < 52)
  assert.ok(depth > 20 && depth < 38)
})

test('either grip blends continuously into a cup and the wrist turns to pour', () => {
  for (const radius of [7, 80]) {
    const pose = { ...gestures([tap(94, -212, radius)]).pose(0), lift: 0.7 }
    const cup = (blend, tip) => rig.solve({ ...pose, scoop: { blend, curl: 1, tip } })
    let previous = rig.solve(pose)
    for (let i = 1; i <= 100; i++) {
      const next = cup(i / 100, 1)
      assert.ok(next.wrist.distanceTo(previous.wrist) < 3)
      assert.ok(next.elbow.distanceTo(previous.elbow) < 3)
      previous = next
    }
    const tilted = previous.rotations[0].clone()
    assert.ok(tilted.angleTo(cup(1, 0).rotations[0]) > 0.4)
  }
})

test('scrubbing through a scoop and back to zero blend restores the identical drawing mesh', () => {
  for (const radius of [8, 80]) {
    const pose = gestures([tap(421, 345, radius)]).pose(-0.1)
    const before = rig.update(pose)
    const skin = rig.posed.slice()
    rig.update({ ...pose, scoop: { blend: 1, curl: 1, tip: 0.4 } })
    assert.notDeepEqual(rig.posed, skin)
    const after = rig.update({ ...pose, scoop: { blend: 0, curl: 1, tip: 1 } })
    assert.deepEqual(rig.posed, skin)
    assert.deepEqual(after.wrist, before.wrist)
    assert.deepEqual(after.elbow, before.elbow)
  }
})
