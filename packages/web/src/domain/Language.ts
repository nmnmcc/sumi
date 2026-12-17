/** The languages a game can be read in, as data. */
import { Schema } from "effect"

/** Which way a language is written. */
export const Direction = Schema.Literals(["ltr", "rtl"])
export type Direction = typeof Direction.Type

/** A language the game can be read in, as offered to the player. */
export const Language = Schema.Struct({
  /** Its BCP 47 tag. */
  locale: Schema.String,
  /** Its name in itself. */
  name: Schema.String,
  dir: Direction
})
export type Language = typeof Language.Type
