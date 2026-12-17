/** The saves screen's slots and the query tag of everything that reads saves. */
import type { SaveSlot } from "@sumi/core"
import { Schema } from "effect"
import { Query } from "effect/ui"

/** Saving, loading and importing make every query of saves stale. */
export const SavesTag = Query.Tag("sumi/saves")

/** The screens shown over the game: saving, loading, the backlog, settings. */
export const Overlay = Schema.Literals(["save", "load", "backlog", "settings"])
export type Overlay = typeof Overlay.Type

/** A numbered place on the saves screen, saved or empty. */
export const Slot = Schema.Struct({
  slot: Schema.String,
  /** Epoch milliseconds; `null` when empty. */
  savedAt: Schema.NullOr(Schema.Number),
  preview: Schema.NullOr(Schema.String)
})
export type Slot = typeof Slot.Type

/** Slots `"1"` to `"count"`, filled from the saves the engine has. */
export const slots = (saved: ReadonlyArray<SaveSlot>, count: number): ReadonlyArray<Slot> => {
  const byName = new Map(saved.map((save) => [save.slot, save]))
  return Array.from({ length: count }, (_, i) => {
    const slot = String(i + 1)
    const save = byName.get(slot)
    return { slot, savedAt: save?.savedAt ?? null, preview: save?.preview ?? null }
  })
}
