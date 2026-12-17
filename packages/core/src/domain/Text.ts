/**
 * Displayable text, kept language-neutral until it is shown: a stable id, a
 * template with `{n}` placeholders, and the interpolated values. A `Language`
 * turns it into a string: its translation swaps the template by id, and its
 * locale formats the values.
 */
import { Schema } from "effect"

/** An interpolated value. Values are kept as data (saves hold them), so JSON primitives. */
export const Arg = Schema.Union([Schema.String, Schema.Number, Schema.Boolean, Schema.Null])
export type Arg = typeof Arg.Type

export const Text = Schema.Struct({
  id: Schema.String,
  template: Schema.String,
  args: Schema.Array(Arg)
})
export type Text = typeof Text.Type

/**
 * One text in another language: the template it was translated from and the
 * translated template, `null` until there is one.
 */
export const TranslationEntry = Schema.Struct({ source: Schema.String, text: Schema.NullOr(Schema.String) })
export type TranslationEntry = typeof TranslationEntry.Type

/**
 * A story in another language, by text id: the format of `story.json`
 * (SPEC.md 9.1). An entry is used only while its `source` is still the text's
 * template, so a line edited after it was translated shows as written until
 * its translation is checked again, never as the translation of what it used
 * to say.
 */
export const Translation = Schema.Record(Schema.String, TranslationEntry)
export type Translation = typeof Translation.Type

/** The language text is shown in: a BCP 47 locale and the translation into it (empty for the source language). */
export const Language = Schema.Struct({ locale: Schema.String, translation: Translation })
export type Language = typeof Language.Type

const toArg = (value: unknown): Arg =>
  value === null || typeof value === "string" || typeof value === "number" || typeof value === "boolean"
    ? value
    : String(value)

/** Text with the id `id`. Values other than JSON primitives are interpolated as `String(value)`. */
export const make = (id: string, template: string, args: ReadonlyArray<unknown> = []): Text => ({
  id,
  template,
  args: args.map(toArg)
})

// -- ids outside the stories ----------------------------------------------------
// Story text gets `<fileKey>:<hash>` ids from the compiler; a file key ends in
// `.md`, so these cannot collide with one.

/** The game's title. */
export const title = (template: string): Text => make("game:title", template)

/** The name of the cast member `id`. */
export const castName = (id: string, template: string): Text => make(`cast:${id}`, template)

/** The name of a speaker outside the cast (`**???**`); one id per distinct name. */
export const speakerName = (template: string): Text => make(`speaker:${template}`, template)

// -- formatting -------------------------------------------------------------------

interface Formatters {
  readonly number: Intl.NumberFormat
  readonly graphemes: Intl.Segmenter
}

const formatters = new Map<string, Formatters>()

/** Intl objects are costly to construct and immutable, so one per locale. */
const formattersOf = (locale: string): Formatters => {
  let found = formatters.get(locale)
  if (found === undefined) {
    found = {
      number: new Intl.NumberFormat(locale),
      graphemes: new Intl.Segmenter(locale, { granularity: "grapheme" })
    }
    formatters.set(locale, found)
  }
  return found
}

const placeholder = /\{(\d+)\}/g

/** The template to show `text` with in `language`: its translation, if there is one of what it says now. */
export const templateIn = (text: Text, language: Language): string => {
  const entry = language.translation[text.id]
  return entry !== undefined && entry.text !== null && entry.source === text.template ? entry.text : text.template
}

/**
 * The text to show in `language`: the translated template (or the source one)
 * with its values filled in, numbers formatted for the locale. A placeholder
 * without a value stays as written.
 */
export const format = (text: Text, language: Language): string =>
  templateIn(text, language).replace(placeholder, (whole, index: string) => {
    const value = text.args[Number(index)]
    return value === undefined
      ? whole
      : typeof value === "number"
      ? formattersOf(language.locale).number.format(value)
      : String(value)
  })

/** How many user-perceived characters (extended grapheme clusters) `text` has. */
export const graphemes = (text: string, locale: string): number => {
  let count = 0
  for (const _ of formattersOf(locale).graphemes.segment(text)) count++
  return count
}

/**
 * The length, in UTF-16 code units, of the first `count` graphemes of `text`:
 * where to cut it so that no character is split. All of it for `null`.
 */
export const graphemePrefix = (text: string, count: number | null, locale: string): number => {
  if (count === null) return text.length
  let seen = 0
  for (const { index } of formattersOf(locale).graphemes.segment(text)) {
    if (seen === count) return index
    seen++
  }
  return text.length
}
