import type { Answer, Brief } from '../ai/contract.ts'
import type { Values } from '../ai/controls.ts'
import type { Axis, View, viewsFor } from '../camera/camera.ts'
import type { Format, Orientation } from '../camera/delivery.ts'
import type { AutomaticView } from '../camera/framing.ts'
import type { Pattern, Recipe } from '../drawing/patterns.ts'
import type { PhotoPalette } from '../photo/region.ts'
import type { PhotoFit } from '../photo/suitability.ts'
import type { CutDesk } from '../cut/desk.ts'
import type { FilmSettings, replay } from '../replay/replay.ts'
import type { Elbow } from '../robot/pivot.ts'
import type { Stroke } from '../sand/sand.ts'
import type { Tip } from '../sand/tips.ts'
import type { Channel, Recordings } from '../soundtrack/foley.ts'
import type { Artifact } from '../stage/stage.ts'
import type { TableModel } from '../stage/tableModel.ts'
import type { Scene } from '../story/composition.ts'
import type { Cue, Story } from '../story/story.ts'
import type { StoryTime } from '../story/storyTime.ts'
import type { PreparedEdits } from './director/edits.ts'
import type { StudioScene } from './director/scene.ts'
import type { PhotoCredit, PhotoOutput, PhotoPlan } from './photo/library.ts'
import type { Tab } from './shell/tabs.ts'

// What the features of the app offer each other. main.ts builds one Editor.
// Each feature names the parts it uses with Pick<Editor, …>, and reaches them
// when the user acts, so the order they are built in hardly matters.
//
// Two records are shared: the drawing, and the choices it is filmed with.
// Any other state belongs to the one feature that changes it, and the others
// read it through the interface below.
export interface Editor {
  art: Art
  drawing: Drawing
  choices: Choices
  settings: Settings
  controls: Controls
  history: History
  store: DrawingStore
  tabs: Tabs
  workspace: Workspace
  playback: Playback
  frame: Frame
  camera: Camera
  cut: CutDesk
  timeline: Timeline
  shots: Shots
  table: Table
  light: LightControls
  arm: Arm
  tool: HandTool
  pen: Pen
  scenes: Scenes
  sound: Sound
  guide: Guide
  photos: Photos
  photo: PhotoToSand
  director: Director
  exporter: Exporter
  library: Library
  // Show the current state on every control.
  refresh(): void
}

// The player that draws the film on the preview canvas.
export type Art = Awaited<ReturnType<typeof replay>>

// The open drawing: what undo steps through and what is saved with the film.
export interface Drawing {
  strokes: Stroke[]
  // The example pattern it came from, until the first new stroke.
  recipe?: Recipe
  // Layered sand on bare glass, instead of marks in a full bed.
  bare: boolean
  study?: 'valley' | 'crescent'
  story: Story
}

// The film choices that no form control holds.
export interface Choices {
  // Undefined is the flat plate, which has no camera to move.
  view?: View
  tracking?: AutomaticView
  // Keep the arm on the overhead plate when the 3D camera is unavailable.
  overheadArm: boolean
  // Vertical for short-form feeds or landscape for YouTube.
  orientation: Orientation
  // How the drawing lies on the tray: across, or along for a tall subject.
  axis: Axis
  elbow: Elbow
  artifact: Artifact
  // An imported table object, and whether it stands in for the artifact.
  model?: TableModel
  useModel: boolean
  lamp: NonNullable<FilmSettings['backlight']>
}

export interface Settings {
  read(): FilmSettings
  save(): void
  // Film with a changed control, keeping the sand contact under the playhead.
  apply(control: string): void
}

// The controls the AI Director can set.
export interface Controls {
  // The current values of the controls in a change, so undo can restore them.
  prior(changes?: Values): Values | undefined
  set(changes: Values): void
}

// One step of undo. Settings are kept only when the edit changed them.
export type Edit = Omit<Drawing, 'bare' | 'story'> & { bare?: boolean; story?: Story; controls?: Values }

export interface History {
  remember(changes?: Values): void
  // A demo plays from the start. Any other action shows the drawing in place.
  replace(next: Edit, action?: 'edit' | 'demo'): void
  undo(): void
  redo(): void
  // The drawing that undo or redo would bring back.
  next(to: 'undo' | 'redo'): Edit | undefined
  refresh(): void
}

export interface DrawingStore {
  // Keep the open drawing in this browser.
  save(): void
  // Keep what its sand looks like over time, so it opens at once next time.
  // Waits for a pause in the edits unless told otherwise.
  keepMeasurements(wait?: number): void
}

export interface Tabs {
  readonly current: Tab
  show(tab: Tab, focus?: boolean): void
}

export interface Workspace {
  widen(wide: boolean): void
}

export interface Playback {
  // Progress through the source film, 0 to 1, and seconds of screen time.
  readonly position: number
  readonly playhead: number
  readonly playing: boolean
  readonly timing: StoryTime
  runtime(): number
  screenTime(at: number): number
  draw(at: number, editing?: boolean, elapsed?: number, clock?: number): void
  // Move without drawing. The next draw at this position keeps the playhead.
  place(at: number): void
  play(): void
  stop(): void
  seek(at: number): void
  seekScreen(seconds: number): void
  // Let lifted grains come to rest after a stroke.
  settle(): void
  refresh(): void
}

// The film's frame and the format it is cut to.
export interface Frame {
  format(): Format
  choose(format: Format): void
  orient(next: Orientation, settled?: boolean): void
  lay(next: Axis, settled?: boolean): void
}

export interface Camera {
  // Option-drag is moving the camera.
  readonly steering: boolean
  presets(): ReturnType<typeof viewsFor>
  move(next: View | undefined, settled?: boolean, automatic?: AutomaticView): void
  show(): void
  // Where a paused film best shows this camera.
  preview(): number
  // Film from overhead once the 3D camera is lost. True when it just was.
  fallBack(): boolean
}

// The tracks of a Story film.
export interface Timeline {
  // Show these shots, or the plain bar without any.
  show(shots?: Cue[]): void
  refresh(): void
  // Start at the opening scene once the next film is drawn.
  open(): void
  // Act on a key. False when it is not one of the timeline's.
  press(key: string): boolean
}

export interface Shots {
  show(): void
  // Bring the controls of the current shot forward, at one of Mica's beats.
  open(beat?: number): void
}

export interface Table {
  // A sand picked by hand outranks the director's choice for a photo.
  readonly sandChosen: boolean
  choose(local: boolean): void
  // Drop an imported object once WebGL is lost. True when it just was.
  fallBack(): boolean
}

export interface LightControls {
  show(): void
  // Explain what the knobs and the local light will do in the film.
}

export interface Arm {
  readonly inspecting: boolean
  // How far the tip is raised by hand, 0 to 1.
  readonly lift: number
  inspect(on: boolean): void
  resetLift(): void
  show(): void
  readOut(): void
  refresh(): void
}

// The tip, stroke and gesture used to draw by hand.
export interface HandTool {
  readonly tip: Tip
  show(recipe?: Recipe): void
  recipe(pattern: Pattern): Recipe
  // Start with the stroke that suits the surface.
  suit(bare: boolean, fresh: boolean): void
  // A new stroke at this point. A gesture replaces it with its own marks
  // once it is lifted.
  begin(point: Stroke['points'][number]): Stroke
  finish(mark: Stroke): Stroke[] | undefined
  refresh(): void
}

export interface Pen {
  // The drawing surface is open.
  readonly inking: boolean
  // The pointer drawing on the glass now.
  readonly pointer?: number
  // Holds a tracking camera still while drawing.
  readonly fixed?: View
  toggle(): void
  leave(): void
  // Close the surface without redrawing, before another drawing replaces it.
  close(): void
  refresh(): void
}

export interface Scenes {
  // Open a drawing made of scenes as a film of its own.
  // timed has the holds its story was cut for, when they differ from now.
  film(strokes: Stroke[], plans?: Answer['shots'][], story?: Story, timed?: number[]): void
  // Rename a finished scene or change how long it holds.
  edit(scene: Scene): void
  show(): void
  refresh(): void
}

export interface Sound {
  readonly mix: Record<Channel, number>
  readonly recordings: Recordings
  // The master volume, 0 to 100.
  readonly volume: number
  // Restart the film clock, and the sound with it, from this screen time.
  sync(offset: number): void
  time(now: number): number
  // Synthesize the take while paused, so Play can sound at once.
  prime(): void
  stop(): void
}

export interface Guide {
  readonly image?: HTMLImageElement
  show(image?: HTMLImageElement): void
}

export type PhotoRef = { id: string; plan?: PhotoPlan; fit?: PhotoFit; credit?: PhotoCredit }

export interface Photos {
  // The library entry of an open photo, once it is saved.
  record(image: HTMLImageElement): Promise<PhotoRef | undefined> | undefined
  open(file: File, asGuide: boolean, photo?: PhotoRef): Promise<void>
  // Mark the open photo in the library.
  mark(): void
  saveFit(id: string, fit: PhotoFit): Promise<void>
  savePlan(id: string, plan: PhotoPlan): Promise<void>
  saveOutput(id: string, output: PhotoOutput): Promise<void>
}

// One plan, drawing or review runs at a time.
export interface PhotoJob {
  readonly running: boolean
  start(cancel: () => void): object
  is(job: object): boolean
  // Cancel the job if it is still running.
  end(): void
}

export interface PhotoToSand {
  readonly job: PhotoJob
  readonly image?: HTMLImageElement
  // The photo fitted to the glass, upright as it is filmed.
  readonly shown: HTMLCanvasElement
  readonly plan?: PhotoPlan
  // The drawing on the glass was made from a photo.
  readonly drawn: boolean
  // What the sand could be made of, or one sand for a performance.
  readonly palette: PhotoPalette
  // Its width over its height.
  aspect(): number
  // The user's creative direction for the AI Director.
  readonly brief: string
  modelLabel(provider: Brief['provider'], model: string): string
  load(image: HTMLImageElement): void
  // Open a photo to plan with the AI Director.
  direct(image: HTMLImageElement): void
  close(): void
  // Turn the photo with the drawing's axis, or show the sand in a new light.
  refit(): void
  showSand(): void
  report(text: string): void
  // Draw the open photo, with the director's plan when there is one. seen is
  // the axis the photo was shown on when the proposal was made.
  create(options?: { proposal?: Answer; plan?: PhotoPlan; seen?: Axis; append?: boolean }): void
  refresh(): void
}

export interface Director {
  scene(): StudioScene
  // Check a proposal against the scene before anything changes. seen is the
  // axis of the picture its positions refer to.
  prepare(answer: Answer, scene: StudioScene, seen?: Axis): PreparedEdits
  // Cut the film to the proposed shots. False when none of them match.
  direct(answer: Pick<Answer, 'shots'>): boolean
  generate(): Promise<void>
  refresh(): void
}

// The library of compositions, shared with the storyboard.
export interface Library {
  // Save the cut of an open library film after an edit.
  changed(): void
}

export interface Exporter {
  readonly running: boolean
  // Percent done, shown in the page title.
  readonly progress: string
  readonly open: boolean
  showKind(): void
  summarize(): void
}
