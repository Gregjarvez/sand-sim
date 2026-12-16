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

export interface SceneInspector {
  show(): void
  open(panel: 'chat' | 'scene' | 'film'): void
}

