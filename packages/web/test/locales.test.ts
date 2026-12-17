import { assert, describe, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { direction, negotiate } from "../src/domain/Locale.ts"
import { format, Messages, type Plural, plural, type Ui } from "../src/domain/Messages.ts"
import { catalogs, fallback } from "../src/locales/index.ts"

/** The first languages Sumi speaks, as asked for. */
const required = [
  "ar-SA", "de-DE", "en-US", "es-ES", "fr-FR", "hi", "id", "ja", "ko", "pt-BR", "ru", "th", "tr", "vi", "zh-Hans", "zh-Hant"
]

const loaded = Effect.forEach(
  Object.entries(catalogs),
  ([locale, load]) => Effect.map(Effect.promise(load), (messages) => [locale, messages] as const)
)

const placeholders = (template: string) => new Set([...template.matchAll(/\{(\w+)\}/g)].map(([, name]) => name!))

const forms = (message: string | Plural): ReadonlyArray<readonly [string, string]> =>
  typeof message === "string" ? [["", message]] : Object.entries(message)

describe("catalogs", () => {
  it("are the required locales, each a canonical BCP 47 tag, falling back to en-US", () => {
    assert.deepStrictEqual(Object.keys(catalogs).sort(), [...required].sort())
    for (const locale of required) assert.strictEqual(Intl.getCanonicalLocales(locale)[0], locale)
    assert.strictEqual(fallback, "en-US")
  })

  it.effect("have every message and nothing else", () =>
    Effect.gen(function*() {
      for (const [locale, messages] of yield* loaded) {
        const decoded = Schema.decodeUnknownExit(Messages)(messages, { onExcessProperty: "error" })
        assert.isTrue(decoded._tag === "Success", `${locale}: ${String(decoded)}`)
      }
    }))

  it.effect("give a counted message exactly the forms their language's plural rules use", () =>
    Effect.gen(function*() {
      for (const [locale, messages] of yield* loaded) {
        const categories = new Intl.PluralRules(locale).resolvedOptions().pluralCategories
        for (const [key, message] of Object.entries(messages)) {
          if (typeof message === "string") continue
          assert.sameMembers(Object.keys(message), [...categories], `${locale} ${key}`)
        }
      }
    }))

  it.effect("use the source's placeholders: none unknown, none dropped (a form for one count may leave the count out)", () =>
    Effect.gen(function*() {
      const source = (yield* loaded).find(([locale]) => locale === "en-US")![1]
      for (const [locale, messages] of yield* loaded) {
        for (const [key, message] of Object.entries(messages) as ReadonlyArray<[keyof Messages, string | Plural]>) {
          const wanted = new Set(forms(source[key]).flatMap(([, template]) => [...placeholders(template)]))
          for (const [form, template] of forms(message)) {
            const used = placeholders(template)
            for (const name of used) assert.isTrue(wanted.has(name), `${locale} ${key} ${form}: unknown {${name}}`)
            for (const name of wanted) {
              const optional = name === "count" && (form === "zero" || form === "one" || form === "two")
              assert.isTrue(optional || used.has(name), `${locale} ${key} ${form}: no {${name}}`)
            }
          }
        }
      }
    }))
})

describe("formatting", () => {
  const ui = (locale: string, messages: Messages): Ui => ({ locale, dir: direction(locale), messages })

  it.effect("picks the plural form the language needs", () =>
    Effect.gen(function*() {
      const ru = ui("ru", yield* Effect.promise(catalogs.ru))
      assert.deepStrictEqual([1, 2, 5, 21, 1.5].map((n) => plural(ru, ru.messages.imported, n)), [
        "Импортирован 1 элемент.",
        "Импортировано 2 элемента.",
        "Импортировано 5 элементов.",
        "Импортирован 21 элемент.",
        "Импортировано 1,5 элемента."
      ])
      const ar = ui("ar-SA", yield* Effect.promise(catalogs["ar-SA"]))
      assert.deepStrictEqual([0, 1, 2, 3, 11, 100].map((n) => plural(ar, ar.messages.imported, n)), [
        "لم يُستورد أي عنصر.",
        "استُورد عنصر واحد.",
        "استُورد عنصران.",
        "استُوردت ٣ عناصر.",
        "استُورد ١١ عنصرًا.",
        "استُورد ١٠٠ عنصر."
      ])
      const ja = ui("ja", yield* Effect.promise(catalogs.ja))
      assert.strictEqual(plural(ja, ja.messages.imported, 1), "1件のデータを取り込みました。")
    }))

  it.effect("formats numbers for the locale and sets string values apart for bidirectional text", () =>
    Effect.gen(function*() {
      const ar = ui("ar-SA", yield* Effect.promise(catalogs["ar-SA"]))
      assert.strictEqual(format(ar, ar.messages.saved, { slot: 12 }), "حُفظت في الخانة ١٢.")
      assert.strictEqual(
        format(ar, ar.messages.otherGameFile, { game: "rain-v2" }),
        "ملف الحفظ هذا يخص لعبة أخرى (⁨rain-v2⁩)."
      )
      const de = ui("de-DE", yield* Effect.promise(catalogs["de-DE"]))
      assert.strictEqual(format(de, de.messages.fileUnreadable, { name: "a.json" }), "Die Datei „⁨a.json⁩“ konnte nicht gelesen werden.")
      assert.strictEqual(format(de, "{missing}", {}), "{missing}")
    }))
})

describe("languages", () => {
  const ui = Object.keys(catalogs)

  it("fit a reader's languages to the ones there are, by script, then region", () => {
    const cases: ReadonlyArray<readonly [ReadonlyArray<string>, string | undefined]> = [
      [["zh-CN"], "zh-Hans"],
      [["zh-TW"], "zh-Hant"],
      [["zh-HK"], "zh-Hant"],
      [["zh-SG"], "zh-Hans"],
      [["pt-PT"], "pt-BR"],
      [["es-419"], "es-ES"],
      [["ar-EG"], "ar-SA"],
      [["en-GB"], "en-US"],
      [["fr-CA", "en-US"], "fr-FR"],
      [["fa", "en-AU"], "en-US"],
      [["not a tag", "ja-JP"], "ja"],
      [["sr-Latn"], undefined],
      [[], undefined]
    ]
    for (const [wanted, expected] of cases) assert.strictEqual(negotiate(wanted, ui), expected, wanted.join(","))
  })

  it("know which way they are written", () => {
    assert.deepStrictEqual(required.filter((locale) => direction(locale) === "rtl"), ["ar-SA"])
    assert.deepStrictEqual(["he", "fa", "ur", "dv", "yi", "ckb", "ug"].map(direction), Array(7).fill("rtl"))
    assert.deepStrictEqual(["mn", "sr", "uz-Arab", "ks-Deva"].map(direction), ["ltr", "ltr", "rtl", "ltr"])
  })
})
