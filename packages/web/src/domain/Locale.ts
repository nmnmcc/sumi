/**
 * Languages as BCP 47 tags, and what the platform's `Intl` knows about them:
 * which of a set of languages best fits what a person reads, which way a
 * language is written, and the language's name in itself.
 *
 * It has no dependencies (`Direction` is a type only): the boot script of a
 * single-file game uses it before anything else has loaded.
 */
import type { Direction } from "./Language.ts"

/** `tag` as a locale; `undefined` if it is not a well-formed language tag. */
const parse = (tag: string): Intl.Locale | undefined => {
  try {
    return new Intl.Locale(tag)
  } catch {
    return undefined
  }
}

/**
 * Scripts written right to left: ISO 15924 codes of the scripts whose letters
 * are strong right-to-left (Unicode Bidi_Class R or AL).
 */
const rightToLeft = new Set([
  "Adlm", "Arab", "Armi", "Avst", "Chrs", "Cprt", "Elym", "Hatr", "Hebr", "Hung", "Khar", "Lydi", "Mand", "Mani",
  "Mend", "Merc", "Mero", "Narb", "Nbat", "Nkoo", "Orkh", "Ougr", "Palm", "Phli", "Phlp", "Phnx", "Prti", "Rohg",
  "Samr", "Sarb", "Sogd", "Sogo", "Syrc", "Thaa", "Yezi"
])

/** The direction `locale` is written in, from its script (given, or the likely one: `ar` is `ar-Arab`). */
export const direction = (locale: string): Direction =>
  rightToLeft.has(parse(locale)?.maximize().script ?? "") ? "rtl" : "ltr"

/**
 * The names of `locales` each in itself ("日本語", "العربية"): how someone who
 * reads a language finds it in a list. A region is named only where two of
 * the locales would otherwise get the same name ("português (Brasil)" next
 * to "português europeu", but "English" alone).
 */
export const autonyms = (locales: ReadonlyArray<string>): ReadonlyArray<string> => {
  const name = (tag: string) => {
    const locale = parse(tag)
    return locale === undefined
      ? tag
      : new Intl.DisplayNames([locale.baseName], { type: "language" }).of(locale.baseName) ?? tag
  }
  const short = locales.map((tag) => {
    const locale = parse(tag)
    return locale === undefined
      ? tag
      : name(locale.script === undefined ? locale.language : `${locale.language}-${locale.script}`)
  })
  return locales.map((tag, i) => short.indexOf(short[i]!) === short.lastIndexOf(short[i]!) ? short[i]! : name(tag))
}

/**
 * The tag of `available` that best fits `wanted` (most wanted first), as the
 * Unicode likely subtags see languages. For each wanted tag in turn: the same
 * tag; else the same language, script and region once filled in (`zh-TW` is
 * `zh-Hant-TW`); else the same language and script (`pt-PT` reads `pt-BR`,
 * `zh-HK` reads `zh-Hant`, `es-419` reads `es-ES`; `zh-TW` doesn't read
 * `zh-Hans`). Tags that are not well formed are passed over.
 */
export const negotiate = (wanted: ReadonlyArray<string>, available: ReadonlyArray<string>): string | undefined => {
  const offered = available.flatMap((tag) => {
    const locale = parse(tag)
    return locale === undefined ? [] : [{ tag, baseName: locale.baseName, full: locale.maximize() }]
  })
  for (const tag of wanted) {
    const locale = parse(tag)
    if (locale === undefined) continue
    const full = locale.maximize()
    const sameScript = (other: Intl.Locale) => other.language === full.language && other.script === full.script
    const found = offered.find((o) => o.baseName === locale.baseName) ??
      offered.find((o) => sameScript(o.full) && o.full.region === full.region) ??
      offered.find((o) => sameScript(o.full))
    if (found !== undefined) return found.tag
  }
  return undefined
}
