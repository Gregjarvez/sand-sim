import assert from 'node:assert/strict'
import test from 'node:test'
import { PerspectiveCamera, Vector3 } from 'three'
import { aim, required, turn, views, viewsFor } from '../src/lightbox/camera.ts'
import { fromGlass, onGlass, toGlass } from '../src/studio/direction.ts'
import { left, top } from '../src/lightbox/film.ts'
import { height, width } from '../src/lightbox/sand.ts'

const answer = (regions, marks = []) => ({
  message: '',
  changes: [],
  shots: [],
  marks,
  artist: { detail: 50, contrast: 100, texture: 50, relief: 0, passes: 1, regions },
})
const region = (x, y, radius = 10) => ({ label: 'r', x, y, radius, order: 'early' })

test('positions on the upright picture land on the glass and come back', () => {
  for (const axis of ['across', 'along'])
    for (const [x, y] of [[0, 0], [25, 80], [100, 40]]) {
      const glass = toGlass(x, y, axis)
      assert.deepEqual(fromGlass(glass.x, glass.y, axis), { x, y })
    }
  // Along the tray, the top of the picture is the left end of the glass
  // and its left edge is the near side.
  assert.deepEqual(toGlass(50, 0, 'along'), { x: 0, y: 50 })
  assert.deepEqual(toGlass(0, 50, 'along'), { x: 50, y: 100 })
})

test('the camera along the tray sees the drawing upright', () => {
  const camera = aim(new PerspectiveCamera(), viewsFor('portrait', 'along').crane, 'portrait')
  const screen = (u, v) => {
    const p = new Vector3(left + (u / 100) * width, -top - (v / 100) * height, 0).project(camera)
    return [(p.x + 1) / 2, (1 - p.y) / 2]
  }
  // The picture's top and left, as the director placed them.
  const topLeft = toGlass(10, 10, 'along'), bottomRight = toGlass(90, 90, 'along')
  const a = screen(topLeft.x, topLeft.y), b = screen(bottomRight.x, bottomRight.y)
  assert.ok(a[0] < b[0] && a[1] < b[1])
  assert.equal(turn('along'), 90)
})

test('a vertical film frames the tray larger with the drawing along it', () => {
  const fit = (axis) => {
    const view = viewsFor('portrait', axis).crane
    return Math.max(...[[0, 0], [width, height]].map(([x, y]) => required(view, x, y, 0, 1.8, 'portrait')))
  }
  assert.ok(fit('along') < 0.8 * fit('across'))
  assert.ok(viewsFor('portrait', 'along').crane.distance < 0.8 * views.crane.distance)
})

test('a plan placed on one axis follows the photo when laid on the other', () => {
  // A tall photo, half as wide as it is tall.
  const tall = 0.5
  const seen = answer([region(50, 50), region(50, 10, 6)], [{ tool: 'stylus', width: 8, pressure: 50, points: [{ x: 50, y: 90 }] }])
  // On its own axis, regions only turn onto the glass.
  const same = onGlass(seen, 'along', 'along', tall)
  assert.deepEqual([same.artist.regions[0].x, same.artist.regions[0].y], [50, 50])
  assert.ok(Math.abs(same.artist.regions[1].radius - 6 * (height / width)) < 1e-9)
  // Across the tray, the tall photo sat in the middle third of the
  // picture. Along it, the same point near its top moves out to the top.
  const turned = onGlass(answer([region(50, 10)]), 'across', 'along', tall)
  const back = fromGlass(turned.artist.regions[0].x, turned.artist.regions[0].y, 'along')
  assert.ok(Math.abs(back.x - 50) < 1e-9)
  assert.ok(Math.abs(back.y - 10) < 1e-9)
  // A region at the photo's left edge stays at its left edge, which lies
  // farther out in the upright picture along the tray.
  const across = (924 / 1360) * tall // the photo's share of the picture width
  const along = (1360 / 924) * tall
  const edge = onGlass(answer([region(50 - 50 * across, 50, 4)]), 'across', 'along', tall)
  const lifted = fromGlass(edge.artist.regions[0].x, edge.artist.regions[0].y, 'along')
  assert.ok(Math.abs(lifted.x - 50 * (1 - along)) < 1e-6)
  assert.ok(edge.artist.regions[0].radius > 4)
  // Marks move with the photo too.
  assert.deepEqual(same.marks[0].points[0], toGlass(50, 90, 'along'))
})
