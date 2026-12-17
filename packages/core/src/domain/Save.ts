/** Player inputs, replay checkpoints, save files, and what can go wrong saving. */
import { Schema } from "effect"
import { Scene } from "./Scene.ts"
import * as Text from "./Text.ts"

/** A player input at a wait point; the replay log is a list of these. */
export const Input = Schema.TaggedUnion({
  Advance: {},
  Choose: { index: Schema.Int }
})
export type Input = typeof Input.Type

/**
 * Where a replay can start: taken on entering a top-level label. `state` is
 * the game state encoded with the game's State schema; `seed` seeds the
 * `Random` service for this label.
 */
export const Checkpoint = Schema.Struct({
  target: Schema.String,
  state: Schema.Json,
  scene: Scene,
  seed: Schema.Int,
  step: Schema.Int
})
export type Checkpoint = typeof Checkpoint.Type

/**
 * A save. Version 2 keeps every line as `Text` (id, template, values), so a
 * save shows in whatever language is current when it is loaded.
 */
export const SaveData = Schema.Struct({
  version: Schema.Literal(2),
  gameId: Schema.String,
  checkpoint: Checkpoint,
  inputs: Schema.Array(Input),
  savedAt: Schema.Number,
  /** The line on screen when saving. */
  preview: Schema.NullOr(Text.Text)
})
export type SaveData = typeof SaveData.Type

/** A saved slot as listed: its preview in the current language. */
export const SaveSlot = Schema.Struct({
  slot: Schema.String,
  savedAt: Schema.Number,
  preview: Schema.NullOr(Schema.String)
})
export type SaveSlot = typeof SaveSlot.Type

// -- errors -------------------------------------------------------------------

/** Saving before a game has started. */
export class NothingToSave extends Schema.TaggedError<NothingToSave>()("NothingToSave", {}) {}

export class EmptySlot extends Schema.TaggedError<EmptySlot>()("EmptySlot", { slot: Schema.String }) {}

/** A save of another game (another `Game.id`). */
export class OtherGame extends Schema.TaggedError<OtherGame>()("OtherGame", { gameId: Schema.String }) {}

/** The store failed, or holds something that is not a save. */
export class StorageFailed extends Schema.TaggedError<StorageFailed>()("StorageFailed", { cause: Schema.Defect() }) {}

export class SaveError extends Schema.TaggedError<SaveError>()("SaveError", {
  reason: Schema.Union([NothingToSave, EmptySlot, OtherGame, StorageFailed])
}) {}
