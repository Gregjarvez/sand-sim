import assert from 'node:assert/strict'
import test from 'node:test'
import { PerspectiveCamera, Vector3 } from 'three'
import {
  aim,
  centre as glass,
  clampView,
  focus,
  landscapeViews,
  onGlass,
  parseView,
  presetOf,
  reorient,
  required,
  standOff,
  views,
} from '../src/lightbox/camera.ts'
import { frameHeight, frameWidth, left, plateWindow, top } from '../src/lightbox/film.ts'
import { height, width } from '../src/lightbox/sand.ts'

// Where a point on the glass appears in the picture, from the top left.
function screen(camera, x, y, z = 0) {
  const p = new Vector3(left + x, -top - y, z).project(camera)
  return [(p.x + 1) / 2, (1 - p.y) / 2]
}

test('the overhead camera frames the same table as the flat plate', () => {
  const camera = aim(new PerspectiveCamera(), views.overhead)
  for (const [x, y] of [
    [0, 0],
    [width, 0],
    [0, height],
    [width, height],
    [width / 2, height / 2],
  ]) {
    const [u, v] = screen(camera, x, y)
    assert.ok(Math.abs(u * frameWidth - left - x) < 0.5, `x ${u * frameWidth - left} != ${x}`)
    assert.ok(Math.abs(v * frameHeight - top - y) < 0.5, `y ${v * frameHeight - top} != ${y}`)
  }
})

test('a pointer lands on the sand under it from any camera position', () => {
  const camera = new PerspectiveCamera()
  for (const view of [
    ...Object.values(views),
    { orbit: 141, tilt: 33, distance: 80, lens: 24, x: 12, y: -20, z: 9, roll: 17, stop: 4 },
    { orbit: -77, tilt: 4, distance: 300, lens: 120, x: -30, y: 40, z: 0, roll: -40, stop: 1.4 },
  ]) {
    aim(camera, view)
    for (const [x, y] of [
      [3, 5],
      [width - 40, 220],
      [width / 2, height - 1],
    ]) {
      const hit = onGlass(camera, ...screen(camera, x, y))
      assert.ok(hit, 'the glass is in front of the camera')
      assert.ok(Math.hypot(hit[0] - x, hit[1] - y) < 0.05, `${hit} != ${x},${y}`)
    }
    // The point of interest sits in the middle of the frame, the right
    // way up, at the stated distance.
    const cm = 23.6
    const centre = new Vector3(glass.x + view.x * cm, glass.y + view.y * cm, view.z * cm)
    const p = centre.clone().project(camera)
    assert.ok(Math.hypot(p.x, p.y) < 1e-6)
    assert.ok(Math.abs(camera.position.distanceTo(centre) - view.distance * cm) < 1e-6)
    if (!view.roll) {
      const above = centre
        .clone()
        .add(new Vector3(0, 0, 10))
        .project(camera)
      assert.ok(view.tilt === 90 || above.y > 0)
      assert.ok(Math.abs(above.x) < 1e-6)
    }
  }
  // A ray above the horizon never reaches the table.
  aim(camera, { ...views.low, tilt: 4, lens: 18 })
  assert.equal(onGlass(camera, 0.5, 0), undefined)
})

test('orbiting through the vertical keeps the picture upright', () => {
  const camera = new PerspectiveCamera()
  const right = (view) => new Vector3().setFromMatrixColumn(aim(camera, view).matrixWorld, 0)
  for (const orbit of [-120, 0, 45]) {
    const before = right({ ...views.crane, orbit, tilt: 89.5 })
    const after = right({ ...views.crane, orbit, tilt: 90 })
    assert.ok(before.dot(after) > 0.9999)
  }
})

test('saved cameras are restored within the range of the boom', () => {
  assert.deepEqual(parseView('side'), views.side)
  assert.equal(presetOf(parseView('side')), 'side')
  assert.equal(parseView('flat'), undefined)
  assert.equal(parseView({ ...views.low, lens: 'wide' }), undefined)
  const restored = parseView({ ...views.low, distance: 9000, tilt: -30, orbit: 12 })
  assert.deepEqual(restored, { ...views.low, distance: 400, tilt: 4, orbit: 12 })
  assert.equal(presetOf(restored), undefined)
  assert.equal(clampView({ ...views.crane, roll: NaN }).roll, 0)
  // A view saved before the aperture existed opens at the default stop.
  const { stop, ...older } = views.side
  assert.deepEqual(parseView(older), views.side)
  assert.equal(stop, 2.8)
})

test('the lens focuses where it aims and stopping down sharpens the rest', () => {
  const wide = focus({ ...views.low, stop: 1.4 })
  const normal = focus(views.low)
  assert.equal(normal.distance, views.low.distance * 23.6)
  assert.ok(Math.abs(wide.blur / normal.blur - 2) < 1e-9)
  // 50 mm at f/2.8 focused at 95 cm: a 0.99 mm disc on a 36 mm gate.
  assert.ok(Math.abs(normal.blur - 26.45) < 0.05)
  assert.equal(focus({ ...views.low, stop: 16 }).blur, 0)
  assert.ok(focus({ ...views.low, lens: 24 }).blur < normal.blur / 4)
})

test('a landscape film turns the gate, so the tray fills the wider frame', () => {
  const camera = new PerspectiveCamera()
  aim(camera, views.crane, 'landscape')
  assert.equal(camera.aspect, 16 / 9)
  // The same lens sees the vertical film's width as the landscape height.
  const tall = aim(new PerspectiveCamera(), views.crane).fov
  const wide = camera.fov
  const across = (fov, aspect) => 2 * Math.tan((fov * Math.PI) / 360) * aspect
  assert.ok(Math.abs(across(tall, 9 / 16) - 2 * Math.tan((wide * Math.PI) / 360)) < 1e-9)
  // Above the tray still shows every corner of the glass, closer in.
  for (const name of ['crane']) {
    aim(camera, landscapeViews[name], 'landscape')
    for (const [x, y] of [[0, 0], [width, 0], [0, height], [width, height]]) {
      const [u, v] = screen(camera, x, y)
      assert.ok(u > 0 && u < 1 && v > 0 && v < 1, `${name} keeps ${x},${y} in frame`)
    }
  }
  // Fitting the tray needs less distance across a landscape frame.
  const fit = (orientation) =>
    Math.max(...[[0, 0], [width, height]].map(([x, y]) => required(views.crane, x, y, 0, 1.8, orientation)))
  assert.ok(fit('landscape') < 0.8 * fit('portrait'))
  assert.equal(standOff(30, 'landscape'), 30)
  assert.ok(standOff(160, 'landscape') < 125)
  assert.equal(standOff(160), 160)
})

test('the landscape overhead frames the landscape flat plate', () => {
  const camera = aim(new PerspectiveCamera(), landscapeViews.overhead, 'landscape')
  const plate = plateWindow(true)
  for (const [x, y] of [[0, 100], [width, 100], [width / 2, height / 2], [200, height - 100]]) {
    const [u, v] = screen(camera, x, y)
    assert.ok(Math.abs(plate.x + u * plate.width - left - x) < 0.5)
    assert.ok(Math.abs(plate.y + v * plate.height - top - y) < 0.5)
  }
})

test('a fixed view keeps its place when the film turns', () => {
  assert.deepEqual(reorient(views.side, 'portrait', 'landscape'), landscapeViews.side)
  assert.equal(presetOf(landscapeViews.low, 'landscape'), 'low')
  const custom = { ...views.crane, orbit: 12, distance: 200 }
  const turned = reorient(custom, 'portrait', 'landscape')
  assert.equal(turned.orbit, 12)
  assert.ok(turned.distance < custom.distance)
  assert.ok(Math.abs(reorient(turned, 'landscape', 'portrait').distance - 200) < 1e-9)
})
