import { assert, describe, it } from "@effect/vitest"
import { Effect, Schema, Stream } from "effect"
import { TestClock } from "effect/testing"
import { defineCharacter, defineGame, Engine, type Translation } from "../src/index.ts"
import * as Text from "../src/domain/Text.ts"
import * as Sumi from "../src/story/index.ts"
import * as Testing from "../src/testing/index.ts"

const game = defineGame({
  id: "rain",
  locale: "en-us",
  title: "Rain",
  state: Schema.Struct({ coins: Schema.Number }),
  initial: { coins: 1234.5 },
  cast: { kai: defineCharacter({ name: "Kai" }) },
  start: "a.md"
})

const { kai } = Sumi.cast(game)

const a = Sumi.story(game, {
  fileKey: "a.md",
  labels: {
    "": function*($) {
      yield* Sumi.run(Sumi.show(kai))
      yield* Sumi.narrate(Sumi.t("a.md:coins", "You have {0} coins.", [$.coins]))
      yield* Sumi.say(kai, Sumi.t("a.md:here", "ที่นี่ 👨‍👩‍👧"))
      yield* Sumi.say(Sumi.speaker("???"), Sumi.t("a.md:who", "Who is there?"))
      yield* Sumi.menu([Sumi.choice(Sumi.t("a.md:stay", "Stay"), {}), Sumi.choice(Sumi.t("a.md:go", "Go"), {})])
    }
  }
})

const stories = { "a.md": a }

const ja: Translation = {
  "game:title": { source: "Rain", text: "雨" },
  "cast:kai": { source: "Kai", text: "カイ" },
  "speaker:???": { source: "???", text: "？？？" },
  "a.md:coins": { source: "You have {0} coins.", text: "コインは{0}枚。" },
  "a.md:here": { source: "ที่นี่ 👨‍👩‍👧", text: "ここ。" },
  "a.md:who": { source: "Who is there?", text: "誰？" },
  "a.md:stay": { source: "Stay", text: "残る" },
  "a.md:go": { source: "Go", text: "行く" }
}

const japanese = { locale: "ja", translation: ja }

describe("languages", () => {
  it("takes the game's language as a canonical BCP 47 tag, and refuses what is not one", () => {
    assert.strictEqual(game.locale, "en-US")
    assert.throws(() => defineGame({ ...game, cast: {}, locale: "english please" }), RangeError)
  })

  it("formats values for the locale, and keeps a placeholder without a value", () => {
    const coins = Text.make("x", "{0} / {1} / {2}", [1234.5, "1234.5", true])
    const shown = (locale: string) => Text.format(coins, { locale, translation: {} })
    assert.strictEqual(shown("en-US"), "1,234.5 / 1234.5 / true")
    assert.strictEqual(shown("de-DE"), "1.234,5 / 1234.5 / true")
    assert.strictEqual(shown("ar-SA"), "١٬٢٣٤٫٥ / 1234.5 / true")
    assert.strictEqual(shown("hi"), "1,234.5 / 1234.5 / true")
    assert.strictEqual(Text.format(Text.make("x", "{0} {1}", [1]), { locale: "en-US", translation: {} }), "1 {1}")
  })

  it("uses a translation only while it translates what the text says now", () => {
    const text = Text.make("a.md:door", "The door is open.")
    const french = (source: string, translated: string | null) => ({
      locale: "fr-FR",
      translation: { "a.md:door": { source, text: translated } }
    })
    assert.strictEqual(Text.format(text, french("The door is open.", "La porte est ouverte.")), "La porte est ouverte.")
    // The line was edited after it was translated (its id pinned, SPEC.md 10): as written, until checked again.
    assert.strictEqual(Text.format(text, french("The door is shut.", "La porte est fermée.")), "The door is open.")
    // Not translated yet.
    assert.strictEqual(Text.format(text, french("The door is open.", null)), "The door is open.")
    // Anything but a JSON primitive is kept as its string: saves hold the values.
    assert.deepStrictEqual(Text.make("x", "{0}", [{ toString: () => "obj" }, undefined]).args, ["obj", "undefined"])
  })

  it("counts and cuts text between graphemes, never inside one", () => {
    const here = "ที่นี่ 👨‍👩‍👧"
    assert.strictEqual(here.length, 15)
    assert.strictEqual(Text.graphemes(here, "th"), 4)
    assert.deepStrictEqual([0, 1, 2, 3, 4, 5].map((n) => Text.graphemePrefix(here, n, "th")), [0, 3, 6, 7, 15, 15])
    assert.strictEqual(Text.graphemes("नमस्ते", "hi"), 3)
    assert.strictEqual(Text.graphemePrefix("नमस्ते", null, "hi"), 6)
  })

  it.effect("shows the story in the game's language until another is set, then shows everything in that one", () =>
    Effect.gen(function*() {
      const engine = yield* Engine
      yield* engine.start()
      let view = yield* Testing.settled
      assert.strictEqual(view.locale, "en-US")
      assert.strictEqual(view.title, "Rain")
      assert.strictEqual(view.textbox?.text, "You have 1,234.5 coins.")

      view = yield* Testing.play(["advance", "advance", "advance"])
      assert.deepStrictEqual(view.menu?.choices.map((c) => c.text), ["Stay", "Go"])
      assert.deepStrictEqual(view.backlog.map((line) => line.speaker?.name ?? null), [null, "Kai", "???"])

      yield* engine.setLanguage(japanese)
      view = yield* engine.current
      assert.strictEqual(view.locale, "ja")
      assert.strictEqual(view.title, "雨")
      assert.strictEqual(view.textbox?.text, "誰？")
      assert.deepStrictEqual(view.textbox?.speaker, { name: "？？？", color: null })
      assert.deepStrictEqual(view.stage.sprites.map((sprite) => sprite.name), ["カイ"])
      assert.deepStrictEqual(view.menu?.choices.map((c) => c.text), ["残る", "行く"])
      assert.deepStrictEqual(view.backlog.map((line) => [line.lineId, line.speaker?.name ?? null, line.text]), [
        ["a.md:coins", null, "コインは1,234.5枚。"],
        ["a.md:here", "カイ", "ここ。"],
        ["a.md:who", "？？？", "誰？"]
      ])
      // Untranslated text stays in the game's language, its numbers in the shown one.
      yield* engine.setLanguage({ locale: "ar-SA", translation: {} })
      assert.strictEqual((yield* engine.current).backlog[0]?.text, "You have ١٬٢٣٤٫٥ coins.")
    }).pipe(Effect.provide(Testing.layer(game, stories))))

  it.effect("keeps saves in no language: one saved in English lists and loads in Japanese", () =>
    Effect.gen(function*() {
      const engine = yield* Engine
      yield* engine.start()
      yield* Testing.play(["advance"])
      yield* engine.save("1")
      yield* engine.setLanguage(japanese)
      assert.deepStrictEqual((yield* engine.saves).map((slot) => slot.preview), ["ここ。"])
      yield* engine.stop
      yield* engine.load("1")
      const view = yield* Testing.settled
      assert.strictEqual(view.textbox?.text, "ここ。")
      assert.strictEqual(view.backlog[0]?.text, "コインは1,234.5枚。")
    }).pipe(Effect.provide(Testing.layer(game, stories))))

  it.effect("types by grapheme in the language shown", () =>
    Effect.gen(function*() {
      const engine = yield* Engine
      yield* engine.start()
      yield* TestClock.adjust("3 seconds")
      yield* engine.advance
      yield* engine.view.pipe(Stream.filter((view) => view.textbox?.lineId === "a.md:here"), Stream.runHead)
      const shown: Array<number> = []
      for (let i = 0; i < 5; i++) {
        shown.push((yield* engine.current).textbox?.revealed ?? -1)
        yield* TestClock.adjust("100 millis")
      }
      assert.deepStrictEqual(shown, [0, 3, 6, 7, 15])
    }).pipe(Effect.provide(Testing.layer(game, stories, { instant: false, settings: { textSpeed: 10 } }))))
})
