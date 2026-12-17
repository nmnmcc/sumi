/**
 * What the engine shows. It keeps a `State` in no language (lines are `Text`)
 * and publishes it `localize`d into the current `Language`: the view model,
 * everything a renderer needs, as strings. So switching the language, or
 * loading a save made in another one, shows every line in the new language.
 */
import { Schema } from "effect"
import * as Scene from "./Scene.ts"
import * as Text from "./Text.ts"

export const Mode = Schema.Literals(["normal", "skip", "auto"])
export type Mode = typeof Mode.Type

export const Phase = Schema.Literals(["idle", "running", "waitAdvance", "waitChoice", "ended", "error"])
export type Phase = typeof Phase.Type

/** A story failure, for whoever writes the story: not translated. */
export const ViewError = Schema.Struct({ message: Schema.String, target: Schema.NullOr(Schema.String) })
export type ViewError = typeof ViewError.Type

// -- the state, in no language ----------------------------------------------------

export const MenuItem = Schema.Struct({ text: Text.Text, enabled: Schema.Boolean })
export type MenuItem = typeof MenuItem.Type

/** Held by the engine only, never encoded: a checkpoint keeps just the scene. */
export interface State {
  readonly phase: Phase
  readonly mode: Mode
  readonly scene: Scene.Scene
  /** Graphemes of the textbox shown by the typewriter; `null` for all of them. */
  readonly revealed: number | null
  readonly menu: ReadonlyArray<MenuItem> | null
  readonly canRollback: boolean
  readonly error: ViewError | null
}

export const initial: State = {
  phase: "idle",
  mode: "normal",
  scene: Scene.empty,
  revealed: null,
  menu: null,
  canRollback: false,
  error: null
}

export const project = (scene: Scene.Scene) => (state: State): State => ({ ...state, scene })

export const reveal = (count: number | null) => (state: State): State => ({ ...state, revealed: count })

/** The story is running: no menu, no error. */
export const running = (state: State): State => ({ ...state, phase: "running", menu: null, error: null })

/** The story waits for the player. */
export const waiting = (phase: "waitAdvance" | "waitChoice", menu: ReadonlyArray<MenuItem> | null, canRollback: boolean) =>
(state: State): State => ({ ...state, phase, menu, error: null, canRollback })

export const ended = (canRollback: boolean) => (state: State): State => ({
  ...state,
  phase: "ended",
  menu: null,
  error: null,
  canRollback
})

export const failed = (error: ViewError, canRollback: boolean) => (state: State): State => ({
  ...state,
  phase: "error",
  menu: null,
  error,
  canRollback
})

export const withMode = (mode: Mode) => (state: State): State => ({ ...state, mode })

// -- the view model -----------------------------------------------------------------

export const Sprite = Schema.Struct({ ...Scene.Sprite.fields, name: Schema.String })
export type Sprite = typeof Sprite.Type

export const Stage = Schema.Struct({ ...Scene.Stage.fields, sprites: Schema.Array(Sprite) })
export type Stage = typeof Stage.Type

export const Speaker = Schema.Struct({ name: Schema.String, color: Schema.NullOr(Schema.String) })
export type Speaker = typeof Speaker.Type

/** A line in the language of the view model; `lineId` is its text id (for voices, read marks). */
export const Line = Schema.Struct({
  lineId: Schema.String,
  speaker: Schema.NullOr(Speaker),
  text: Schema.String,
  variant: Scene.Variant
})
export type Line = typeof Line.Type

/** The line in the textbox. `revealed` is how much of `text` the typewriter shows, in UTF-16 code units, always between graphemes. */
export const Textbox = Schema.Struct({ ...Line.fields, revealed: Schema.Int })
export type Textbox = typeof Textbox.Type

export const Choice = Schema.Struct({ text: Schema.String, enabled: Schema.Boolean })
export type Choice = typeof Choice.Type

export const Menu = Schema.Struct({ choices: Schema.Array(Choice) })
export type Menu = typeof Menu.Type

export const ViewModel = Schema.Struct({
  /** The BCP 47 locale every string of the story below is in. */
  locale: Schema.String,
  title: Schema.String,
  phase: Phase,
  mode: Mode,
  stage: Stage,
  textbox: Schema.NullOr(Textbox),
  menu: Schema.NullOr(Menu),
  backlog: Schema.Array(Line),
  canRollback: Schema.Boolean,
  error: Schema.NullOr(ViewError)
})
export type ViewModel = typeof ViewModel.Type

/** The view model of `state` in `language`; `title` is the game's title. */
export const localize = (title: Text.Text) => (state: State, language: Text.Language): ViewModel => {
  const line = (said: Scene.Line): Line => ({
    lineId: said.text.id,
    speaker: said.speaker === null ? null : { name: Text.format(said.speaker.name, language), color: said.speaker.color },
    text: Text.format(said.text, language),
    variant: said.variant
  })
  const textbox = state.scene.textbox === null ? null : line(state.scene.textbox)
  return {
    locale: language.locale,
    title: Text.format(title, language),
    phase: state.phase,
    mode: state.mode,
    stage: {
      ...state.scene.stage,
      sprites: state.scene.stage.sprites.map((sprite) => ({ ...sprite, name: Text.format(sprite.name, language) }))
    },
    textbox: textbox === null
      ? null
      : { ...textbox, revealed: Text.graphemePrefix(textbox.text, state.revealed, language.locale) },
    menu: state.menu === null
      ? null
      : { choices: state.menu.map((item) => ({ text: Text.format(item.text, language), enabled: item.enabled })) },
    backlog: state.scene.backlog.map(line),
    canRollback: state.canRollback,
    error: state.error
  }
}
