/** The engine's saved slots, newest first. */
import { Engine, SaveError, SaveSlot } from "@sumi/core"
import { Effect, Schema } from "effect"
import { Query } from "effect/ui"
import { SavesTag } from "../domain/Saves.ts"

export class SaveSlots extends Query.Service<SaveSlots>()("sumi/SaveSlots", {
  success: Schema.Array(SaveSlot),
  error: SaveError,
  // Read again each time the saves screen opens.
  staleTime: 0,
  tags: [SavesTag]
}) {
  static readonly layer = this.toLayer(Effect.map(Effect.service(Engine), (engine) => () => engine.saves))
}
