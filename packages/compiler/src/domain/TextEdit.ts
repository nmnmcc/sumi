/** A change to the Markdown source, at UTF-16 offsets: what tools apply to the file. */
import { Array as Arr, Order, Schema } from "effect"

export const TextEdit = Schema.Struct({
  start: Schema.Int,
  end: Schema.Int,
  newText: Schema.String
})
export type TextEdit = typeof TextEdit.Type

const byStart = Order.mapInput(Order.Number, (edit: TextEdit) => edit.start)

/** Applies edits that do not overlap, whatever their order. */
export const apply = (text: string, edits: ReadonlyArray<TextEdit>): string =>
  Arr.sort(edits, Order.flip(byStart)).reduce(
    (result, edit) => result.slice(0, edit.start) + edit.newText + result.slice(edit.end),
    text
  )
