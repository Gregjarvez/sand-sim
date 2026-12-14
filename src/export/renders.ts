// Finished MP4s are written into the origin's private file system while
// they encode, so a long film never has to fit in the tab's memory. They
// stay listed until deleted, and a render a closed or crashed tab left
// half-written is removed the next time the list is read.

export type Render = { id: string; name: string; size: number; created: number }

const folderName = 'renders'
const partial = '.part'
const lock = (id: string) => 'sand-studio-render:' + id
// Stored as <id>--<download name>, where the id begins with the creation time.
const separator = '--'

type Movable = FileSystemFileHandle & { move(name: string): Promise<void> }

export function canSaveRenders() {
  return (
    typeof navigator !== 'undefined' &&
    typeof navigator.storage?.getDirectory === 'function' &&
    typeof FileSystemFileHandle !== 'undefined' &&
    'createWritable' in FileSystemFileHandle.prototype &&
    'move' in FileSystemFileHandle.prototype &&
    typeof navigator.locks?.request === 'function'
  )
}

async function folder() {
  const root = await navigator.storage.getDirectory()
  return root.getDirectoryHandle(folderName, { create: true })
}

function parse(entry: string) {
  const at = entry.indexOf(separator)
  if (at < 1) return
  const id = entry.slice(0, at)
  const created = parseInt(id.split('-')[0], 36)
  return { id, name: entry.slice(at + separator.length), created: Number.isFinite(created) ? created : 0 }
}

// Hold a lock for the whole render so another tab never sweeps it.
function hold(id: string) {
  let release!: () => void
  const held = new Promise<void>((resolve) => {
    void navigator.locks.request(
      lock(id),
      () =>
        new Promise<void>((done) => {
          release = done
          resolve()
        }),
    )
  })
  return held.then(() => release)
}

export async function startRender(name: string) {
  const id = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8)
  const release = await hold(id)
  const entry = id + separator + name
  try {
    const dir = await folder()
    const handle = (await dir.getFileHandle(entry + partial, { create: true })) as Movable
    const writable = await handle.createWritable()
    let settled = false
    return {
      writable: writable as WritableStream,
      // The encoder has closed the stream. Name the file as finished.
      async finish() {
        settled = true
        try {
          await handle.move(entry)
          return await handle.getFile()
        } finally {
          release()
        }
      },
      async discard() {
        if (settled) return
        settled = true
        try {
          await writable.abort().catch(() => {})
          await dir.removeEntry(entry + partial).catch(() => {})
        } finally {
          release()
        }
      },
    }
  } catch (error) {
    release()
    throw error
  }
}

export async function listRenders(): Promise<Render[]> {
  const dir = await folder()
  const { held = [] } = await navigator.locks.query()
  const busy = new Set(held.map((l) => l.name))
  const renders: Render[] = []
  const leftovers: string[] = []
  for await (const [entry, handle] of dir.entries()) {
    const info = parse(entry)
    if (handle.kind === 'file' && info && entry.endsWith('.mp4')) {
      // Another listing may delete this file between the two steps.
      const file = await (handle as FileSystemFileHandle).getFile().catch(() => undefined)
      if (file) renders.push({ ...info, size: file.size })
    }
    // Anything else was left by an interrupted render, including the
    // browser's own swap files, unless a tab is still writing it.
    else if (!info || !busy.has(lock(info.id))) leftovers.push(entry)
  }
  for (const entry of leftovers) await dir.removeEntry(entry, { recursive: true }).catch(() => {})
  return renders.sort((a, b) => b.created - a.created)
}

export async function renderFile(render: Render) {
  const dir = await folder()
  return (await dir.getFileHandle(render.id + separator + render.name)).getFile()
}

export async function deleteRender(render: Render) {
  const dir = await folder()
  await dir.removeEntry(render.id + separator + render.name)
}

export async function deleteAllRenders() {
  for (const render of await listRenders()) await deleteRender(render)
}
