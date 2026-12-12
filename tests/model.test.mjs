import { readFile } from 'node:fs/promises'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Vector3 } from 'three'
import { readModel } from '../src/lightbox/model.ts'

test('a local GLB is centred and set on the table without changing its proportions', async () => {
  const bytes = await readFile(new URL('../public/lightbox/right.glb', import.meta.url))
  const model = await readModel(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength))
  const box = new Box3().setFromObject(model.object, true)
  const size = box.getSize(new Vector3())
  const centre = box.getCenter(new Vector3())
  assert.ok(Math.hypot(centre.x, centre.z, box.min.y) < 1e-6)
  assert.ok(Math.abs(Math.hypot(size.x, size.z) - 1) < 1e-6)
  let freed = 0
  model.object.traverse((node) => {
    if (node.isMesh) node.geometry.addEventListener('dispose', () => freed++)
  })
  model.dispose()
  assert.ok(freed > 0)
})

test('a malformed prop or external buffer never starts a network request', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', () => {
    throw Error('Attempted network access')
  })
  await assert.rejects(readModel(new ArrayBuffer(4)), /glTF/)
  const text = JSON.stringify({
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 1] }],
    bufferViews: [{ buffer: 0, byteLength: 36 }],
    buffers: [{ uri: 'https://example.invalid/private.bin', byteLength: 36 }],
  })
  const length = Math.ceil(text.length / 4) * 4
  const bytes = new ArrayBuffer(20 + length)
  new Uint32Array(bytes, 0, 5).set([0x46546c67, 2, bytes.byteLength, length, 0x4e4f534a])
  new Uint8Array(bytes, 20).set(new TextEncoder().encode(text.padEnd(length)))
  await assert.rejects(readModel(bytes), /Embed/)
  assert.equal(fetch.mock.callCount(), 0)
})
