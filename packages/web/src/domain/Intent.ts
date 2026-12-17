/** What the player asks of the engine, as data: a Command's argument and a test's expectation. */
import { Mode } from "@sumi/core"
import { Schema } from "effect"
import { UiSchema } from "effect/ui"

export const Intent = UiSchema.TaggedEnum({
  /** A new game at `target`, or at the game's start. */
  Start: { target: Schema.NullOr(Schema.String) },
  Advance: {},
  Choose: { index: Schema.Int },
  Rollback: {},
  SetMode: { mode: Mode },
  /** Leave the game for the title. */
  Stop: {}
})
export type Intent = typeof Intent.Type
