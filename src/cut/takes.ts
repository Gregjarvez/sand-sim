import { kindOf } from '../story/cut.ts'
import { angles, type Angle, type Cue, type Marker } from '../story/story.ts'
import type { CutDesk } from './desk.ts'

// The angles worth offering for a shot, its own first when it is not one
// of the usual ones.
const usual: Angle[] = ['Artwork', 'Detail', 'Mica', 'Low', 'Side', 'Above', 'Wide', 'Arm', 'Reveal']
export function anglesFor(shot: Cue, generated: Marker[] | undefined, mica = true): Angle[] {
  return angles.filter(a => usual.includes(a) ? a !== 'Mica' || mica
    : a === 'Tool' ? shot.tool : generated?.some(m => m.name === a))
    .sort((a, b) => Number(b === shot.name && !usual.includes(b)) - Number(a === shot.name && !usual.includes(a)) ||
      (usual.indexOf(a) + 1 || 99) - (usual.indexOf(b) + 1 || 99))
}
// One picture for each angle, all of the same moment.
export function angleTiles(desk: CutDesk, index: number, names: Angle[], choose: (name: Angle) => void) {
  const shot = desk.shots[index]
  return names.map(name => {
    const tile = document.createElement('button')
    tile.className = 'take k-' + kindOf(name)
    tile.dataset.angle = name
    tile.setAttribute('aria-pressed', String(name === shot.name))
    const source = desk.frames.picture(desk.shots, index, undefined, name)
    const picture = document.createElement('i')
    if (source) picture.style.backgroundImage = `url(${source})`
    const label = document.createElement('span')
    label.textContent = name
    tile.append(picture, label)
    tile.onclick = () => choose(name)
    return tile
  })
}
