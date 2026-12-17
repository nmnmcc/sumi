/**
 * The interface's words in one language (a catalog), and how they become
 * text. A message is a template whose `{name}` placeholders take values:
 * numbers are formatted for the locale (digits, separators), strings are
 * kept. A message that depends on a count has a form per plural category of
 * the locale (`Intl.PluralRules`): Japanese has one, English two, Russian
 * four, Arabic six.
 *
 * Messages are whole sentences: no message is built from pieces of others,
 * so every language can order and inflect them as it needs.
 */
import { Schema } from "effect"
import { Direction, Language } from "./Language.ts"

/** The forms of a message by plural category; `other` always, the rest as the locale has them. */
export const Plural = Schema.Struct({
  zero: Schema.optionalKey(Schema.String),
  one: Schema.optionalKey(Schema.String),
  two: Schema.optionalKey(Schema.String),
  few: Schema.optionalKey(Schema.String),
  many: Schema.optionalKey(Schema.String),
  other: Schema.String
})
export type Plural = typeof Plural.Type

export const Messages = Schema.Struct({
  // The title screen.
  titleMenu: Schema.String,
  start: Schema.String,
  load: Schema.String,
  settings: Schema.String,
  // The game.
  /** The scene's accessible name, which says how to go on. */
  scene: Schema.String,
  dialogue: Schema.String,
  choices: Schema.String,
  theEnd: Schema.String,
  backToTitle: Schema.String,
  /** Above the story's own (untranslated) error message. */
  storyFailed: Schema.String,
  // The quick menu.
  quickMenu: Schema.String,
  rollback: Schema.String,
  auto: Schema.String,
  skip: Schema.String,
  history: Schema.String,
  save: Schema.String,
  title: Schema.String,
  // The screens.
  close: Schema.String,
  /** `{slot}`: the slot's number. */
  slot: Schema.String,
  emptySlot: Schema.String,
  /** A slot button's accessible name. `{slot}`: the number. */
  slotEmpty: Schema.String,
  /** A slot button's accessible name. `{slot}`: the number; `{time}`: when it was saved. */
  slotSaved: Schema.String,
  exportSaves: Schema.String,
  importSaves: Schema.String,
  loadingSaves: Schema.String,
  loadingSettings: Schema.String,
  savesUnreadable: Schema.String,
  settingsUnreadable: Schema.String,
  // Settings.
  language: Schema.String,
  /** The language option that follows the browser's languages. */
  browserLanguage: Schema.String,
  textSpeed: Schema.String,
  /** The fastest text speed: lines appear whole. */
  instant: Schema.String,
  /** `{count}`: characters shown a second. */
  charactersPerSecond: Plural,
  autoDelay: Schema.String,
  musicVolume: Schema.String,
  soundVolume: Schema.String,
  voiceVolume: Schema.String,
  // What came of what the player did.
  /** `{slot}`: the slot's number. */
  saved: Schema.String,
  exported: Schema.String,
  /** `{count}`: entries written. */
  imported: Plural,
  nothingToSave: Schema.String,
  /** `{slot}`: the slot's number. */
  slotIsEmpty: Schema.String,
  otherGameSave: Schema.String,
  storageFailed: Schema.String,
  notASaveFile: Schema.String,
  /** `{name}`: the file's name. */
  fileUnreadable: Schema.String,
  /** `{game}`: the other game's id. */
  otherGameFile: Schema.String,
  settingsNotSaved: Schema.String,
  // When something can't be shown.
  partFailed: Schema.String,
  engineFailed: Schema.String
  // "The game could not start" is in ../locales/bootstrap.ts: said before any catalog loads.
})
export type Messages = typeof Messages.Type

/** The interface's language: what features need to speak to the player. */
export const Ui = Schema.Struct({
  /** The BCP 47 locale of `messages`, for `lang` and for formatting. */
  locale: Schema.String,
  dir: Direction,
  messages: Messages
})
export type Ui = typeof Ui.Type

/** The interface's language, and the languages the story can be read in (the game's own first). */
export const Localized = Schema.Struct({ ui: Ui, languages: Schema.Array(Language) })
export type Localized = typeof Localized.Type

// -- formatting -----------------------------------------------------------------

interface Formatters {
  readonly number: Intl.NumberFormat
  readonly percent: Intl.NumberFormat
  readonly seconds: Intl.NumberFormat
  readonly time: Intl.DateTimeFormat
  readonly plural: Intl.PluralRules
}

const formatters = new Map<string, Formatters>()

/** Intl objects are costly to construct and immutable, so one set per locale. */
const formattersOf = (locale: string): Formatters => {
  let found = formatters.get(locale)
  if (found === undefined) {
    found = {
      number: new Intl.NumberFormat(locale),
      percent: new Intl.NumberFormat(locale, { style: "percent" }),
      seconds: new Intl.NumberFormat(locale, { style: "unit", unit: "second", unitDisplay: "short" }),
      time: new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }),
      plural: new Intl.PluralRules(locale)
    }
    formatters.set(locale, found)
  }
  return found
}

export type Values = Readonly<Record<string, string | number>>

const placeholder = /\{(\w+)\}/g

/**
 * `template` with its placeholders filled in; one without a value stays as
 * written. A string value (a file name, a game's id) may be in any script, so
 * it is set apart as a bidirectional isolate (U+2068 ... U+2069): a Latin name
 * in Arabic text, or an Arabic one in English, doesn't reorder the sentence.
 */
export const format = (ui: Ui, template: string, values: Values = {}): string =>
  template.replace(placeholder, (whole, name: string) => {
    const value = values[name]
    return value === undefined
      ? whole
      : typeof value === "number"
      ? formattersOf(ui.locale).number.format(value)
      : `\u2068${value}\u2069`
  })

/** The form of `message` for `count` (also the `{count}` value), filled in. */
export const plural = (ui: Ui, message: Plural, count: number, values: Values = {}): string =>
  format(ui, message[formattersOf(ui.locale).plural.select(count)] ?? message.other, { ...values, count })

/** A fraction as a percentage: "40%", "40 %", "%٤٠". */
export const percent = (ui: Ui, ratio: number): string => formattersOf(ui.locale).percent.format(ratio)

/** A duration in seconds, abbreviated: "2.5 sec", "2,5 s", "2.5秒". */
export const seconds = (ui: Ui, value: number): string => formattersOf(ui.locale).seconds.format(value)

/** A moment (epoch milliseconds), as a date and time in the locale's calendar. */
export const time = (ui: Ui, ms: number): string => formattersOf(ui.locale).time.format(ms)
