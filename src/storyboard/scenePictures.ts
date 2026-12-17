import { requestStudio, thumbnail } from '../ai/client.ts'
import { chosenModel } from '../ui/modelMenus.ts'
import { pictureModel } from '../ai/pictureModels.ts'
import { sceneLimit } from '../ai/storyboard.ts'
import { insertScene, newScene } from './board.ts'
import type { BoardEditor, ScenePictures } from './boardEditor.ts'
import { get, input, select } from './elements.ts'
import { fitFrame } from './imageFilm.ts'
import { decode, importPicture, pictureName } from './pictures.ts'

// The picture of each scene, made by an image model or brought in from this
// computer. A made picture continues from the one before it.
export function scenePictures(editor: Pick<BoardEditor, 'open' | 'record' | 'canvas' | 'render' | 'say'>): ScenePictures {
  const { open, say } = editor

  function setPicture(sceneId: string, image: HTMLImageElement, made?: string) {
    if (!open.board.scenes.some(s => s.id === sceneId)) return
    editor.record.edit(() => {
      const target = open.board.scenes.find(s => s.id === sceneId)!
      Object.assign(target, { image, picture: pictureName(image), made, x: 50, y: 50, zoom: 100 })
    })
  }
  async function create(sceneId: string, signal: AbortSignal) {
    const { scenes } = open.board
    const index = scenes.findIndex(s => s.id === sceneId)
    const scene = scenes[index]
    if (!scene) return
    if (!scene.prompt.trim()) throw Error('Describe the picture for scene ' + (index + 1) + ' first.')
    const before = scenes[index - 1]
    if (before && !before.image) throw Error('Create the picture for scene ' + index + ' first. Each one continues from the last.')
    say('Making the picture for scene ' + (index + 1) + ' of ' + scenes.length + '…')
    open.working.set(sceneId, 'Making the picture…')
    editor.render()
    try {
      const prompt = scene.prompt
      const result = await requestStudio({
        pictureModel: pictureModel(select('board-images').value),
        intent: 'illustrate', question: prompt, provider: chosenModel().provider, history: [], scene: '{}',
        attachment: before ? 'photo' : 'none', image: before && thumbnail(fitFrame(before)),
      }, signal)
      if (!/^data:image\/(jpeg|png|webp);base64,/.test(result.image)) throw Error('Invalid image response.')
      const image = await decode(result.image)
      signal.throwIfAborted()
      open.working.delete(sceneId)
      setPicture(sceneId, image, prompt)
      say('')
    } finally {
      open.working.delete(sceneId)
    }
  }
  async function add(files: File[]) {
    const pictures = files.filter(f => f.type.startsWith('image/'))
    if (!pictures.length) return
    if (open.board.scenes.length + pictures.length > sceneLimit) return say('A film holds up to ' + sceneLimit + ' scenes.')
    const key = open.id
    try {
      const images = await Promise.all(pictures.map(importPicture))
      if (key !== open.id) return
      editor.record.edit(() => images.forEach((image, i) => {
        const name = pictures[i].name.replace(/\.[^.]+$/, '').slice(0, 48)
        const scene = newScene(name || 'Scene ' + (open.board.scenes.length + 1))
        insertScene(open.board, { ...scene, image, picture: pictureName(image) })
      }))
      say('')
      editor.canvas.fit()
    } catch (error) {
      say((error as Error).message)
    }
  }
  const files = input('board-files')
  get('board-import').onclick = () => files.click()
  files.onchange = () => {
    const chosen = Array.from(files.files ?? [])
    files.value = ''
    void add(chosen)
  }

  return {
    create,
    async createAll(signal) {
      const missing = () => open.board.scenes.find(s => !s.image)
      for (let scene = missing(); scene; scene = missing()) await create(scene.id, signal)
    },
    async replace(scene, file) {
      try {
        setPicture(scene, await importPicture(file))
      } catch (error) {
        say((error as Error).message)
      }
    },
    add,
  }
}
