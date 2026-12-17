/**
 * What the player sets: the language, reading speed and volumes. Kept per
 * game, applied to the engine, the interface and the speakers.
 */
import { Schema } from "effect"
import type { Settings } from "@sumi/core"

export const Volume = Schema.Number.check(Schema.isBetween({ minimum: 0, maximum: 1 }))

export const Preferences = Schema.Struct({
  /** The language to read the game in (BCP 47); `null` follows the browser's languages. */
  language: Schema.NullOr(Schema.String),
  /** Typewriter speed, graphemes (user-perceived characters) a second. */
  textSpeed: Schema.Number.check(Schema.isGreaterThan(0)),
  /** Auto mode's pause after a line. */
  autoDelayMs: Schema.Number.check(Schema.isGreaterThanOrEqualTo(0)),
  musicVolume: Volume,
  soundVolume: Volume,
  voiceVolume: Volume
})
export type Preferences = typeof Preferences.Type

/** The preferences before the player changes any: the game's settings, full volume. */
export const defaults = (settings: Settings): Preferences => ({
  language: null,
  textSpeed: settings.textSpeed,
  autoDelayMs: settings.autoDelayMs,
  musicVolume: 1,
  soundVolume: 1,
  voiceVolume: 1
})

/** The engine settings the preferences decide. */
export const toSettings = (preferences: Preferences): Partial<Settings> => ({
  textSpeed: preferences.textSpeed,
  autoDelayMs: preferences.autoDelayMs
})
