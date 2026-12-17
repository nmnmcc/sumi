/**
 * The story, headless: every route ends, every condition gates what it
 * should, and every translation is complete and up to date.
 */
import { NodeServices } from "@effect/platform-node"
import { assert, describe, it } from "@effect/vitest"
import { extract, sources } from "@sumi/cli"
import { Project } from "@sumi/compiler/project"
import { Engine, Translation } from "@sumi/core"
import * as Testing from "@sumi/core/testing"
import { Effect, FileSystem, Schema } from "effect"
import { stories } from "virtual:sumi/stories"
import game from "../src/game.ts"

const TestGame = Testing.layer(game, stories)

/** From a new game to the first menu: four lines and the thought under her umbrella. */
const toFirstMenu = Array<Testing.Step>(5).fill("advance")

describe("routes", () => {
  it.effect("every route reaches an ending, and every label is reached", () =>
    Effect.gen(function*() {
      const found = yield* Testing.explore(stories)
      assert.deepStrictEqual(found.failures, [])
      assert.strictEqual(found.endings, 5)
      assert.strictEqual(found.truncated, 0)
      assert.deepStrictEqual(found.unvisited, [])
    }).pipe(Effect.provide(TestGame)))

  it.effect("the coin from the waiting room buys her a ticket", () =>
    Effect.gen(function*() {
      const engine = yield* Engine
      yield* engine.start()
      // The waiting room: three lines, then back on the platform: two more.
      const atTheTrain = yield* Testing.play([...toFirstMenu, 2, "advance", "advance", "advance", "advance", "advance"])
      assert.strictEqual(atTheTrain.textbox?.text, "我的票……好像弄丢了。")
      assert.deepStrictEqual(atTheTrain.menu?.choices.map((choice) => choice.enabled), [true, false, true])

      const ending = yield* Testing.play([0, "advance"])
      assert.strictEqual(ending.textbox?.text, "窗外，雨停了。")
      assert.deepStrictEqual(ending.stage.sprites.map((sprite) => [sprite.name, sprite.expr, sprite.at]), [["阿遥", "微笑", 0.75]])
      assert.strictEqual((yield* Testing.play(["advance"])).phase, "ended")
    }).pipe(Effect.provide(TestGame)))

  it.effect("only someone she has talked with can stay with her", () =>
    Effect.gen(function*() {
      const engine = yield* Engine
      yield* engine.start()
      const talked = yield* Testing.play([...toFirstMenu, 0, "advance", "advance", "advance", "advance"])
      assert.strictEqual(talked.textbox?.text, "我的票……好像弄丢了。")
      assert.deepStrictEqual(talked.menu?.choices.map((choice) => choice.enabled), [false, true, true])

      // The stationmaster's guess comes from the seeded randomness, the same on every replay.
      yield* engine.start()
      const asked = yield* Testing.play([...toFirstMenu, 1, "advance", "advance"])
      assert.match(asked.textbox?.text ?? "", /^大概晚 (?:[5-9]|1[0-5]) 分钟吧。$/)
      const atTheTrain = yield* Testing.play(["advance", "advance", "advance", "advance"])
      assert.deepStrictEqual(atTheTrain.menu?.choices.map((choice) => choice.enabled), [false, false, true])
    }).pipe(Effect.provide(TestGame)))
})

describe("translations", () => {
  const locales = ["en-US", "ja", "ar-SA"]

  const translation = (locale: string) =>
    Effect.gen(function*() {
      const fs = yield* FileSystem.FileSystem
      const text = yield* fs.readFileString(new URL(`../locales/${locale}/story.json`, import.meta.url).pathname)
      return yield* Schema.decodeUnknownEffect(Schema.fromJsonString(Translation))(text)
    })

  /** `{0}`, `{1}`… in a template. */
  const placeholders = (template: string) => [...template.matchAll(/\{\d+\}/g)].map(([p]) => p).sort()

  it.effect("each is complete, translates what the game says now, and keeps every placeholder", () =>
    Effect.gen(function*() {
      const project = yield* Project
      const manifests = yield* Effect.forEach(yield* project.stories, (file) =>
        Effect.map(project.compile(file), (result) => result.manifest))
      const texts = sources(game, manifests)
      for (const locale of locales) {
        const result = extract(texts, yield* translation(locale))
        assert.deepStrictEqual([locale, result.added, result.changed, result.removed], [locale, [], [], []])
        for (const [id, entry] of Object.entries(result.translation)) {
          assert.isNotNull(entry.text, `${locale} ${id}`)
          assert.deepStrictEqual(placeholders(entry.text!), placeholders(entry.source), `${locale} ${id}`)
        }
      }
    }).pipe(
      Effect.provide(Project.layer({ tsconfig: new URL("../tsconfig.json", import.meta.url).pathname })),
      Effect.provide(NodeServices.layer)
    ), { timeout: 60_000 })

  it.effect("the game reads in each, numbers and all", () =>
    Effect.gen(function*() {
      const firstWords = Effect.gen(function*() {
        const engine = yield* Engine
        yield* engine.start()
        const view = yield* Testing.play(["advance"])
        return [view.locale, view.title, view.textbox?.text]
      })
      const shown = yield* Effect.forEach(locales, (locale) =>
        Effect.flatMap(translation(locale), (translation) =>
          firstWords.pipe(Effect.provide(Testing.layer(game, stories, { language: { locale, translation } })))))
      assert.deepStrictEqual(shown, [
        ["en-US", "The Last Train", "It’s pouring. You have 3 coins in your pocket; a ticket costs two."],
        ["ja", "終電", "ひどい雨だ。ポケットには硬貨が3枚。切符は一枚で硬貨二枚。"],
        ["ar-SA", "القطار الأخير", "المطر غزير. في جيبك ٣ قطع نقدية، وثمن التذكرة قطعتان."]
      ])
    }).pipe(Effect.provide(NodeServices.layer)))
})
