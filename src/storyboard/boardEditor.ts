import type { CutDesk } from '../cut/desk.ts'
import type { Board, Message } from './board.ts'
import type { boardCanvas } from './boardCanvas.ts'
import type { Film } from './compositions.ts'

// What the parts of the storyboard offer each other. storyboardPage.ts builds
// one, and each part names what it uses with Pick<BoardEditor, …>.
export interface BoardEditor {
  open: OpenBoard
  record: BoardRecord
  job: BoardJob
  canvas: ReturnType<typeof boardCanvas>
  pictures: ScenePictures
  film: BoardFilm
  conversation: Conversation
  inspector: SceneInspector
  sheet: SceneSheet
  // Show the board as it is now on the canvas and every panel.
  render(): void
  say(text: string): void
}

// The board on screen. Its id is unset in the library.
export interface OpenBoard {
  id?: string
  board: Board
  chat: Message[]
  film?: Film
  selected?: string
  // Each scene's rehearsed sand, and the scenes a job is working on.
  sand: NonNullable<Film['sand']>
  working: Map<string, string>
}

// Saving and undo. Every change to the board goes through here.
export interface BoardRecord {
  // Grows with every change, so a job can tell whether you carried on.
  readonly revision: number
  // Undo would take back the last reply of Studio AI.
  readonly replied: boolean
  remember(): Board
  // One undo step, saved and shown.
  edit(change: () => void): void
  // One undo step for each visit to a text field.
  track(field: HTMLInputElement | HTMLTextAreaElement): void
  changed(): void
  undo(): void
  keepReply(before: Board): void
  // Save now if a change is waiting, and wait for saves under way.
  flush(): Promise<unknown>
  close(): void
  show(): void
}

// Pictures and drawing share one job. The conversation runs beside it.
export interface BoardJob {
  readonly running: boolean
  run(work: (signal: AbortSignal) => Promise<void>): Promise<void>
  cancel(): void
}

export interface ScenePictures {
  create(scene: string, signal: AbortSignal): Promise<void>
  createAll(signal: AbortSignal): Promise<void>
  replace(scene: string, file: File): Promise<void>
  add(files: File[]): Promise<void>
}

export interface BoardFilm {
  // The film still matches the board it was drawn from.
  isCurrent(): boolean
  // The drawn film with the current titles and holds of its board.
  named(): Film | undefined
  // Show the next step towards a film.
  showNext(): void
  // Forget the director's plans when the board closes.
  reset(): void
}

export interface Conversation {
  readonly busy: boolean
  ask(text: string): Promise<void>
  show(): void
  showAbout(): void
  cancel(): void
}

// What the Lightbox lends the storyboard, so a drawn film can be cut there.
export interface FilmStage {
  readonly cut: CutDesk
  readonly playing: boolean
  // The film has Mica, so it can be filmed.
  readonly mica: boolean
  readonly canUndo: boolean
  readonly canRedo: boolean
  // Put this film on the table, unless it is there. False without a 3D camera.
  load(film: Film): boolean
  play(): void
  stop(): void
  undo(): void
  redo(): void
  // Show the picture in here, or back in the Lightbox.
  lend(place?: HTMLElement): void
}

// The drawn film as one line of shots per scene.
export interface SceneSheet {
  readonly shown: boolean
  open(film: Film): boolean
  close(): void
  // Close what is open in the sheet. False when nothing is.
  back(): boolean
  // Act on a key. False when it is not one of the sheet's.
  press(event: KeyboardEvent): boolean
}

export interface SceneInspector {
  show(): void
  open(panel: 'chat' | 'scene' | 'film'): void
}

