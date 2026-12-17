/**
 * What came of something the player did (saving, importing, ...), kept as
 * data and put into words only when shown: so it is in the interface's
 * language even if that changes while it is on screen.
 */
import type { SaveError } from "@sumi/core"
import { Schema } from "effect"
import { format, plural, type Ui } from "./Messages.ts"
import type { SaveFileError } from "./SaveFile.ts"

export const Notice = Schema.TaggedUnion({
  Saved: { slot: Schema.String },
  Exported: {},
  Imported: { count: Schema.Int },
  NothingToSave: {},
  SlotIsEmpty: { slot: Schema.String },
  OtherGameSave: {},
  StorageFailed: {},
  NotASaveFile: {},
  FileUnreadable: { name: Schema.String },
  OtherGameFile: { game: Schema.String },
  SettingsNotSaved: {}
})
export type Notice = typeof Notice.Type

export const ofSaveError = (error: SaveError): Notice => {
  switch (error.reason._tag) {
    case "NothingToSave":
      return Notice.cases.NothingToSave.make({})
    case "EmptySlot":
      return Notice.cases.SlotIsEmpty.make({ slot: error.reason.slot })
    case "OtherGame":
      return Notice.cases.OtherGameSave.make({})
    case "StorageFailed":
      return Notice.cases.StorageFailed.make({})
  }
}

export const ofSaveFileError = (error: SaveFileError): Notice => {
  switch (error.reason._tag) {
    case "NotASaveFile":
      return Notice.cases.NotASaveFile.make({})
    case "FileUnreadable":
      return Notice.cases.FileUnreadable.make({ name: error.reason.name })
    case "OtherGameFile":
      return Notice.cases.OtherGameFile.make({ game: error.reason.game })
    case "StoreFailed":
      return Notice.cases.StorageFailed.make({})
  }
}

/** Slot ids are numerals, shown as numbers of the locale (`3`, `٣`). */
export const slotNumber = (slot: string): string | number => /^\d+$/.test(slot) ? Number(slot) : slot

/** The notice in the interface's language. */
export const toText = (ui: Ui, notice: Notice): string => {
  const m = ui.messages
  return Notice.match(notice, {
    Saved: ({ slot }) => format(ui, m.saved, { slot: slotNumber(slot) }),
    Exported: () => m.exported,
    Imported: ({ count }) => plural(ui, m.imported, count),
    NothingToSave: () => m.nothingToSave,
    SlotIsEmpty: ({ slot }) => format(ui, m.slotIsEmpty, { slot: slotNumber(slot) }),
    OtherGameSave: () => m.otherGameSave,
    StorageFailed: () => m.storageFailed,
    NotASaveFile: () => m.notASaveFile,
    FileUnreadable: ({ name }) => format(ui, m.fileUnreadable, { name }),
    OtherGameFile: ({ game }) => format(ui, m.otherGameFile, { game }),
    SettingsNotSaved: () => m.settingsNotSaved
  })
}

