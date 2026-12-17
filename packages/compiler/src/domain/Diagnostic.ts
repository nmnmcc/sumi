/** Problems found in a story, at UTF-16 offsets of the Markdown source. */
import { Schema } from "effect"

export const Category = Schema.Literals(["error", "warning"])

/** A problem in the Markdown, at UTF-16 offsets of the source. */
export const Diagnostic = Schema.Struct({
  code: Schema.Int,
  category: Category,
  messageText: Schema.String,
  start: Schema.Int,
  length: Schema.Int
})
export type Diagnostic = typeof Diagnostic.Type

/** Diagnostic codes of the compiler (1000–1999); `source` is `"sumi"`. */
export const Codes = {
  OutsideStoryRoot: 1000,
  InvalidTarget: 1002,
  Unsupported: 1003,
  InvalidCastName: 1004,
  ItemWithoutLink: 1005,
  NotAMenu: 1006,
  InvalidFrontmatter: 1007,
  ExtraTitle: 1009,
  UnknownPictureKind: 1010,
  /** Reported by `Project.compile`, which can see files; `compile` cannot. */
  PictureNotFound: 1011
} as const

export const source = "sumi"
