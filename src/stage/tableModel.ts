import {
  Box3,
  Camera,
  Group,
  Light,
  LoadingManager,
  Mesh,
  SkinnedMesh,
  Texture,
  Vector3,
  type Object3D,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { shiftDown, shiftRight } from '../tools/film.ts'

// Imported objects are held in memory for the current tab. The preview
// and encoder can each clone the scene and share its geometry and textures.
export type TableModel = Awaited<ReturnType<typeof readModel>>

function release(root: Object3D) {
  const textures = new Set<Texture>()
  root.traverse((node) => {
    if (!(node instanceof Mesh)) return
    if (node instanceof SkinnedMesh) node.skeleton.dispose()
    node.geometry.dispose()
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      for (const value of Object.values(material)) if (value instanceof Texture) textures.add(value)
      material.dispose()
    }
  })
  for (const texture of textures) {
    texture.dispose()
    const image = texture.source.data
    if (typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap) image.close()
  }
}

export async function readModel(data: ArrayBuffer) {
  const header = new DataView(data)
  if (data.byteLength < 20 || header.getUint32(0, true) !== 0x46546c67 || header.getUint32(4, true) !== 2) {
    throw Error('Choose a binary glTF 2.0 model (.glb).')
  }
  // Embedded images are loaded from local data or object URLs. Reject
  // external buffers and textures even if the loader treats one as optional.
  const manager = new LoadingManager()
  let external = false
  manager.setURLModifier((url) => {
    if (url.startsWith('data:') || url.startsWith('blob:')) return url
    external = true
    throw Error('External model resource')
  })
  const file = await new GLTFLoader(manager).parseAsync(data, '').catch(() => undefined)
  if (!file?.scene || external) {
    if (file?.scene) release(file.scene)
    throw Error(
      external
        ? 'Embed the textures and buffers in the GLB.'
        : 'Could not read this GLB. Try an uncompressed model.',
    )
  }
  const scene = file.scene
  const helpers: Object3D[] = []
  let meshes = 0
  scene.traverse((node) => {
    if (node instanceof Light || node instanceof Camera) helpers.push(node)
    if (node instanceof Mesh) {
      meshes++
      node.castShadow = node.receiveShadow = true
    }
  })
  for (const node of helpers) node.removeFromParent()
  // Keep the authored up axis and transforms. Re-centre the footprint on
  // the table and rest the lowest vertex on the wood, regardless of units.
  const box = new Box3().setFromObject(scene, true)
  const centre = box.getCenter(new Vector3())
  const size = box.getSize(new Vector3())
  const span = Math.max(Math.hypot(size.x, size.z), size.y * 0.7)
  if (!meshes || !Number.isFinite(span) || span <= 0) {
    release(scene)
    throw Error('Choose a GLB with a visible 3D object.')
  }
  const object = new Group()
  const offset = new Group()
  offset.add(scene)
  offset.position.set(-centre.x, -box.min.y, -centre.z)
  object.add(offset)
  object.scale.setScalar(1 / span)
  function mount() {
    const instance = new Group()
    instance.add(clone(object))
    // Binary glTF uses Y up. In the overhead frame Z faces the viewer.
    instance.rotation.x = Math.PI / 2
    instance.position.set(899 + shiftRight, -113 - shiftDown, 0)
    instance.scale.setScalar(216)
    function detach() {
      instance.removeFromParent()
      // Only the skeleton is per-renderer. Preview and film share the
      // imported textures and geometry until the artist replaces the file.
      instance.traverse((node) => {
        if (node instanceof SkinnedMesh) node.skeleton.dispose()
      })
    }
    return { instance, detach }
  }
  return { object, mount, dispose: () => release(scene) }
}
