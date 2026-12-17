/** Presentation settings: defaults per game, changeable by the player. */
import { Schema } from "effect"

export const Settings = Schema.Struct({
  /** Typewriter speed in characters per second; `Infinity` shows lines at once. */
  textSpeed: Schema.Number,
  /** Auto mode: base delay plus a per-character delay before advancing. */
  autoDelayMs: Schema.Number,
  autoPerCharMs: Schema.Number,
  /** Skip mode: delay between lines. */
  skipDelayMs: Schema.Number,
  /** Default duration of background / CG transitions. */
  transitionMs: Schema.Number,
  backlogSize: Schema.Int,
  /** How many checkpoints rollback can reach back through. */
  maxCheckpoints: Schema.Int
})
export type Settings = typeof Settings.Type

export const defaults: Settings = {
  textSpeed: 40,
  autoDelayMs: 1200,
  autoPerCharMs: 40,
  skipDelayMs: 50,
  transitionMs: 400,
  backlogSize: 200,
  maxCheckpoints: 100
}
