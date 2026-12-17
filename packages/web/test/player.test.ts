import { assert, describe, layer } from "@effect/vitest"
import { Engine } from "@sumi/core"
import { Effect, Layer, Schema } from "effect"
import { KeyValueStore } from "effect/persistence"
import { HtmlFiles } from "effect/ui/html"
import { HtmlLocator, HtmlPlay, TestFiles } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { Player } from "../src/components/Player.ts"
import { SaveFileJson } from "../src/domain/SaveFile.ts"
import { catalogs } from "../src/locales/index.ts"
import { Localization } from "../src/localization/Localization.ts"
import { PreferredLanguages } from "../src/localization/PreferredLanguages.ts"
import { PreferencesStore } from "../src/preferences/services/PreferencesStore.ts"
import { defaultFeatures } from "../src/run.ts"
import { SaveFiles } from "../src/saves/SaveFiles.ts"
import { game, stories, translations } from "./fixture.ts"

/**
 * Everything `run` provides but the browser, for a player who reads
 * `languages`: the engine, the stores and the languages over one in-memory
 * store, and the default features. The host goes beneath them, so their
 * fibers settle with every step.
 */
const page = (languages: ReadonlyArray<string>) =>
  Layer.mergeAll(
    Localization.layer(game, { translations }).pipe(Layer.provide(PreferredLanguages.layer(languages))),
    SaveFiles.layer(game.id),
    defaultFeatures,
    TestFiles.layer
  ).pipe(
    Layer.provideMerge(PreferencesStore.layer(game)),
    Layer.provideMerge(Engine.layer(game, stories, { seed: 1, instant: true })),
    Layer.provideMerge(KeyValueStore.layerMemory),
    Layer.provideMerge(TestHost.layer())
  )

const button = (name: string | RegExp) => HtmlLocator.role("button", { name })
const line = Locator.className("sumi-revealed")
const scene = Locator.className("sumi-scene")
const player = Locator.className("sumi-player")

describe("Player", () => {
  layer(page(["en-GB", "zh-CN"]), { buildPerTest: true })("in English", (it) => {
    it.effect("plays from the title: lines, a choice, saving, the title again and loading", () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(Player, {})
        // en-GB reads the en-US translation and interface.
        yield* play.expect(player).toHaveAttributes({ lang: "en-US", dir: "ltr" })
        yield* play.expect(HtmlLocator.role("heading", { name: "Rainy Night" })).toExist()

        yield* play.click(button("Start"))
        yield* play.expect(line).toHaveText("It's raining.")
        yield* play.click(scene)
        yield* play.expect(line).toHaveText("Let's go home.")
        yield* play.expect(Locator.className("sumi-speaker")).toHaveText("Me")

        yield* play.click(scene)
        yield* play.expect(button("The locked door")).toBeDisabled()
        // 3 takes the third choice.
        yield* play.press("3")
        yield* play.expect(line).toHaveText("The right road.")

        yield* play.click(button("Save"))
        yield* play.expect(HtmlLocator.role("dialog", { name: "Save" })).toExist()
        yield* play.click(button("Slot 1, empty"))
        yield* play.expect(HtmlLocator.role("status")).toHaveText("Saved to slot 1.")
        yield* play.click(button("Close"))
        yield* play.expect(HtmlLocator.role("dialog")).toBeAbsent()

        yield* play.click(button("Title"))
        yield* play.expect(HtmlLocator.role("heading", { name: "Rainy Night" })).toExist()
        yield* play.expect(line).toBeAbsent()

        yield* play.click(button("Load"))
        yield* play.expect(button("Slot 2, empty")).toBeDisabled()
        yield* play.click(button(/^Slot 1, saved /))
        yield* play.expect(HtmlLocator.role("dialog")).toBeAbsent()
        yield* play.expect(line).toHaveText("The right road.")
      }))

    it.effect("rolls back, and switches auto mode by the key in A's place on any layout", () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(Player, {})
        yield* play.click(button("Start"))
        yield* play.click(scene)
        yield* play.expect(line).toHaveText("Let's go home.")
        yield* play.click(button("Back"))
        yield* play.expect(line).toHaveText("It's raining.")
        yield* play.press("a", { code: "KeyA" })
        yield* play.expect(button("Auto")).toHaveAttribute("aria-pressed", "true")
        // The same key on a Russian layout types ф.
        yield* play.press("ф", { code: "KeyA" })
        yield* play.expect(button("Auto")).toHaveAttribute("aria-pressed", "false")
        // While an input method composes, keys are the text's, not the game's.
        yield* play.press("a", { code: "KeyA", composing: true })
        yield* play.expectIgnored()
        yield* play.expect(button("Auto")).toHaveAttribute("aria-pressed", "false")
      }))

    it.effect("exports the saves to a file and imports them back", () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(Player, {})
        yield* play.click(button("Start"))
        yield* play.click(button("Save"))
        yield* play.click(button("Slot 2, empty"))
        yield* play.click(button("Export saves"))
        yield* play.expect(HtmlLocator.role("status")).toHaveText("Saves exported.")

        const [file] = yield* TestFiles.downloads
        assert.strictEqual(file?.name, "web-fixture.sumisave.json")
        const saved = Schema.decodeUnknownSync(SaveFileJson)(yield* HtmlFiles.readAsText(file!))
        assert.deepStrictEqual(Object.keys(saved.entries), ["saves/2"])

        yield* play.change(HtmlLocator.label("Import saves"), { files: [file!] })
        yield* play.expect(HtmlLocator.role("status")).toHaveText("Imported 1 item.")

        const other = new File([JSON.stringify({ ...saved, game: "another" })], "x.sumisave.json")
        yield* play.change(HtmlLocator.label("Import saves"), { files: [other] })
        // The other game's id is a value in the sentence, set apart as a bidirectional isolate.
        yield* play.expect(HtmlLocator.role("status")).toHaveText("This save file is from another game (⁨another⁩).")
      }))

    it.effect("keeps the player's preferences, the language among them, and shows everything in a new one at once", () =>
      Effect.gen(function*() {
        // Loading a catalog the first time is real I/O, longer than a step waits
        // for: done here, so the switch below takes only the steps it shows.
        yield* Effect.promise(() => catalogs["ar-SA"]())
        const play = yield* HtmlPlay.make(Player, {})
        yield* play.click(button("Start"))
        yield* play.expect(line).toHaveText("It's raining.")

        yield* play.click(button("Settings"))
        yield* play.type(HtmlLocator.label("Music volume"), "40")
        yield* play.expect(Locator.text("40%")).toExist()
        yield* play.change(HtmlLocator.label("Language"), { value: "ar-SA" })
        // The interface follows the story's new language, right to left.
        yield* play.expect(player).toHaveAttributes({ lang: "ar-SA", dir: "rtl" })
        yield* play.expect(HtmlLocator.role("dialog", { name: "الإعدادات" })).toExist()
        yield* play.expect(Locator.text("٤٠٪؜")).toExist()
        const preferences = yield* PreferencesStore
        assert.deepStrictEqual(
          [(yield* preferences.current).language, (yield* preferences.current).musicVolume],
          ["ar-SA", 0.4]
        )

        yield* play.click(button("إغلاق"))
        yield* play.expect(line).toHaveText("إنها تمطر.")
        yield* play.expect(Locator.className("sumi-line")).toHaveAttributes({ lang: "ar-SA", dir: "rtl" })

        // Back to the browser's languages.
        yield* play.click(button("الإعدادات"))
        yield* play.change(HtmlLocator.label("اللغة"), { value: "" })
        yield* play.expect(player).toHaveAttributes({ lang: "en-US", dir: "ltr" })
        yield* play.click(button("Close"))
        yield* play.expect(line).toHaveText("It's raining.")
      }))
  })

  layer(page(["ar-EG", "en-US"]), { buildPerTest: true })("in Arabic", (it) => {
    it.effect("reads right to left, in Arabic, with Arabic-Indic digits", () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(Player, {})
        yield* play.expect(player).toHaveAttributes({ lang: "ar-SA", dir: "rtl" })
        yield* play.expect(HtmlLocator.role("heading", { name: "ليلة ممطرة" })).toHaveAttributes({ lang: "ar-SA", dir: "rtl" })
        yield* play.click(button("ابدأ"))
        yield* play.expect(line).toHaveText("إنها تمطر.")
        yield* play.click(button("حفظ"))
        yield* play.click(button("الخانة ١، فارغة"))
        yield* play.expect(HtmlLocator.role("status")).toHaveText("حُفظت في الخانة ١.")
      }))
  })

  layer(page(["ja-JP"]), { buildPerTest: true })("for a Japanese reader of a game not translated into Japanese", (it) => {
    it.effect("speaks Japanese around a story shown in its own language", () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(Player, {})
        yield* play.expect(player).toHaveAttributes({ lang: "ja", dir: "ltr" })
        yield* play.expect(HtmlLocator.role("heading", { name: "雨夜" })).toHaveAttributes({ lang: "zh-Hans" })
        yield* play.click(button("はじめから"))
        yield* play.expect(line).toHaveText("下雨了。")
        // Chinese text marked as Chinese, so it gets Chinese glyphs in a Japanese page.
        yield* play.expect(Locator.className("sumi-line")).toHaveAttributes({ lang: "zh-Hans" })
        yield* play.expect(button("オート")).toExist()
      }))
  })

  layer(page([]), { buildPerTest: true })("for a browser that names no language", (it) => {
    it.effect("shows the story in its own language and the interface in English", () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(Player, {})
        yield* play.expect(player).toHaveAttributes({ lang: "en-US" })
        yield* play.expect(HtmlLocator.role("heading", { name: "雨夜" })).toExist()
        yield* play.expect(button("Start")).toExist()
      }))
  })
})
