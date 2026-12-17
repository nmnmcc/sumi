/**
 * Saves exported to a file (SPEC.md 8.2): everything a game keeps in the
 * browser's store, to back it up or carry it to another browser.
 */
import { Schema } from "effect"

export const SaveFile = Schema.Struct({
  format: Schema.Literal(1),
  /** The game's id: a file is only imported into the same game. */
  game: Schema.String,
  /** ISO 8601. */
  exportedAt: Schema.String,
  /** The game's store entries, keys without the `sumi/<game>/` prefix. */
  entries: Schema.Record(Schema.String, Schema.String)
})
export type SaveFile = typeof SaveFile.Type

/** The text of a save file. */
export const SaveFileJson = Schema.fromJsonString(SaveFile)

/** Where a game's entries are in the store. */
export const prefix = (game: string): string => `sumi/${game}/`

export const fileName = (game: string): string => `${game}.sumisave.json`

/** Not a save file at all. */
export class NotASaveFile extends Schema.TaggedError<NotASaveFile>()("NotASaveFile", { issue: Schema.String }) {
  override get message(): string {
    return `Not a save file: ${this.issue}`
  }
}

/** The browser could not read the chosen file. */
export class FileUnreadable extends Schema.TaggedError<FileUnreadable>()("FileUnreadable", { name: Schema.String }) {
  override get message(): string {
    return `The file "${this.name}" could not be read.`
  }
}

/** A save file of another game. */
export class OtherGameFile extends Schema.TaggedError<OtherGameFile>()("OtherGameFile", { game: Schema.String }) {
  override get message(): string {
    return `A save file of another game (${this.game}).`
  }
}

/** The browser's store failed. */
export class StoreFailed extends Schema.TaggedError<StoreFailed>()("StoreFailed", { cause: Schema.Defect() }) {
  override get message(): string {
    return "The browser's store failed."
  }
}

export class SaveFileError extends Schema.TaggedError<SaveFileError>()("SaveFileError", {
  reason: Schema.Union([NotASaveFile, FileUnreadable, OtherGameFile, StoreFailed])
}) {
  override get message(): string {
    return this.reason.message
  }
}
