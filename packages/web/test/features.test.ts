import { assert, describe, it, layer } from "@effect/vitest"
import type { Stage as StageData } from "@sumi/core"
import { Context, Effect, Layer, Schema } from "effect"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay, HtmlScene } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { Choices, ChoicesEvents, DefaultChoices } from "../src/components/Choices.ts"
import { DefaultQuickMenu, QuickMenuEvents } from "../src/components/QuickMenu.ts"
import { DefaultSavesScreen, SavesScreenEvents } from "../src/components/SavesScreen.ts"
import { DefaultSettingsScreen, SettingsScreenEvents } from "../src/components/SettingsScreen.ts"
import { BacklogScreenEvents, DefaultBacklogScreen, ScrollToEnd } from "../src/components/BacklogScreen.ts"
import { DefaultStage, leavingOf } from "../src/components/Stage.ts"
import { DefaultTextbox, Textbox } from "../src/components/Textbox.ts"
import type { Ui } from "../src/domain/Messages.ts"
import type { Preferences } from "../src/domain/Preferences.ts"
import { layer as page, withFeatures } from "../src/run.ts"
import { game, stories } from "./fixture.ts"
import { messages as arSA } from "../src/locales/ar-SA/messages.ts"
import { messages as enUS } from "../src/locales/en-US/messages.ts"
import { messages as ru } from "../src/locales/ru/messages.ts"

const button = (name: string | RegExp) => HtmlLocator.role("button", { name })

const english: Ui = { locale: "en-US", dir: "ltr", messages: enUS }
const arabic: Ui = { locale: "ar-SA", dir: "rtl", messages: arSA }
const russian: Ui = { locale: "ru", dir: "ltr", messages: ru }

describe("DefaultTextbox", () => {
  it.effect("shows the revealed part, keeps the rest in place, and gives readers the whole line", () =>
    Effect.gen(function*() {
      const s = yield* HtmlScene.make(DefaultTextbox, {
        textbox: {
          lineId: "a.md:1",
          speaker: { name: "我", color: "#f66" },
          text: "下雨了。",
          revealed: 2,
          variant: "say"
        },
        locale: "zh-Hans",
        ui: english
      })
      s.expect(Locator.text("我")).toExist()
        .expect(Locator.className("sumi-revealed")).toHaveText("下雨")
        .expect(Locator.className("sumi-unrevealed")).toHaveText("了。")
        .expect(Locator.attr("aria-live")).toHaveText("下雨了。")
        // The line is in the story's language, the textbox's name in the interface's.
        .expect(Locator.className("sumi-line")).toHaveAttributes({ lang: "zh-Hans", dir: "ltr" })
        .expect(HtmlLocator.role("region", { name: "Dialogue" })).toExist()
    }))

  it.effect("is empty without a line", () =>
    Effect.gen(function*() {
      const s = yield* HtmlScene.make(DefaultTextbox, { textbox: null, locale: "en-US", ui: arabic })
      s.expect(HtmlLocator.role("region", { name: "الحوار" })).toHaveAttribute("class", "sumi-textbox sumi-empty")
    }))
})

describe("DefaultChoices", () => {
  it.effect("offers every choice, in the story's language and direction, and takes only the enabled ones", () =>
    Effect.gen(function*() {
      const s = yield* HtmlScene.make(DefaultChoices, {
        menu: {
          choices: [{ text: "اذهب يسارًا", enabled: true }, { text: "الباب المقفل", enabled: false }, {
            text: "اذهب يمينًا",
            enabled: true
          }]
        },
        locale: "ar-SA",
        ui: english
      })
      s.expect(HtmlLocator.role("navigation", { name: "Choices" })).toExist()
        .expect(button("الباب المقفل")).toBeDisabled()
        .expect(button("اذهب يمينًا")).toHaveAttributes({ lang: "ar-SA", dir: "rtl" })
        .click(button("اذهب يمينًا"))
        .emitted(ChoicesEvents.Chose({ index: 2 }))
    }))
})

describe("DefaultQuickMenu", () => {
  it.effect("turns a mode on, and off again", () =>
    Effect.gen(function*() {
      const s = yield* HtmlScene.make(DefaultQuickMenu, { mode: "auto", canRollback: false, ui: english })
      s.expect(button("Auto")).toHaveAttribute("aria-pressed", "true")
        .expect(button("Back")).toBeDisabled()
        .click(button("Auto"))
        .emitted(QuickMenuEvents.SwitchedMode({ mode: "normal" }))
        .click(button("Skip"))
        .emitted(QuickMenuEvents.SwitchedMode({ mode: "skip" }))
        .click(button("Load"))
        .emitted(QuickMenuEvents.Opened({ overlay: "load" }))
    }))
})

describe("DefaultSavesScreen", () => {
  const slots = [
    { slot: "1", savedAt: Date.UTC(2026, 11, 17, 4, 5), preview: "下雨了。" },
    { slot: "2", savedAt: null, preview: null }
  ]

  it.effect("loads only saved slots", () =>
    Effect.gen(function*() {
      const s = yield* HtmlScene.make(DefaultSavesScreen, { action: "load", slots, status: null, locale: "zh-Hans", ui: english })
      s.expect(HtmlLocator.role("dialog", { name: "Load" })).toExist()
        .expect(button("Slot 2, empty")).toBeDisabled()
        .expect(Locator.tag("time")).toHaveAttribute("datetime", "2026-12-17T04:05:00.000Z")
        .expect(Locator.className("sumi-slot-preview")).toHaveAttributes({ lang: "zh-Hans" })
        .expect(Locator.text("下雨了。")).toExist()
        // The time is a string value in the sentence: set apart as a bidirectional isolate.
        .click(button(/^Slot 1, saved \u2068.+\u2069$/))
        .emitted(SavesScreenEvents.Picked({ slot: "1" }))
    }))

  it.effect("saves into any slot, exports and imports", () =>
    Effect.gen(function*() {
      const file = new File(["{}"], "game.sumisave.json")
      const s = yield* HtmlScene.make(DefaultSavesScreen, {
        action: "save",
        slots,
        status: "Saved to slot 1.",
        locale: "en-US",
        ui: english
      })
      s.click(button("Slot 2, empty"))
        .emitted(SavesScreenEvents.Picked({ slot: "2" }))
        .click(button("Export saves"))
        .emitted(SavesScreenEvents.Exported())
        .change(HtmlLocator.label("Import saves"), { files: [file] })
        .emitted(SavesScreenEvents.Imported({ file }))
        .expect(HtmlLocator.role("status")).toHaveText("Saved to slot 1.")
        .click(button("Close"))
        .emitted(SavesScreenEvents.Closed())
        // Escape: the dialog's close request.
        .fire(HtmlLocator.role("dialog"), "cancel")
        .emitted(SavesScreenEvents.Closed())
    }))

  it.effect("numbers the slots in the interface's numerals", () =>
    Effect.gen(function*() {
      const s = yield* HtmlScene.make(DefaultSavesScreen, { action: "save", slots, status: null, locale: "ar-SA", ui: arabic })
      s.expect(HtmlLocator.role("dialog", { name: "حفظ" })).toExist()
        .expect(button("الخانة ٢، فارغة")).toExist()
        .expect(Locator.className("sumi-slot-number")).toHaveCount(2)
    }))
})

describe("DefaultBacklogScreen", () => {
  it.effect("lists the lines in reading order and closes on Escape", () =>
    Effect.gen(function*() {
      const s = yield* HtmlScene.make(DefaultBacklogScreen, {
        backlog: [
          { lineId: "a.md:1", speaker: null, text: "下雨了。", variant: "narrate" },
          { lineId: "a.md:2", speaker: { name: "我", color: null }, text: "回家吧。", variant: "say" },
          // The same line again (a loop) is another entry.
          { lineId: "a.md:1", speaker: null, text: "下雨了。", variant: "narrate" }
        ],
        locale: "zh-Hans",
        ui: russian
      })
      s.expect(HtmlLocator.role("list")).toHaveText("下雨了。我回家吧。下雨了。")
        .expect(HtmlLocator.role("list")).toHaveAttributes({ lang: "zh-Hans" })
        // It opens at the newest line.
        .mounted(HtmlLocator.role("list"), ScrollToEnd)
        .fire(HtmlLocator.role("dialog", { name: "Журнал" }), "cancel")
        .emitted(BacklogScreenEvents.Closed())
    }))
})

describe("DefaultSettingsScreen", () => {
  const preferences: Preferences = {
    language: null,
    textSpeed: 40,
    autoDelayMs: 1500,
    musicVolume: 0.8,
    soundVolume: 1,
    voiceVolume: 1
  }
  const languages = [
    { locale: "zh-Hans", name: "简体中文", dir: "ltr" as const },
    { locale: "ar-SA", name: "العربية", dir: "rtl" as const }
  ]

  it.effect("changes one preference at a time", () =>
    Effect.gen(function*() {
      const s = yield* HtmlScene.make(DefaultSettingsScreen, { preferences, status: null, languages, ui: english })
      s.expect(HtmlLocator.label("Text speed")).toHaveValue("3")
        .expect(Locator.text("40 characters per second")).toExist()
        .expect(HtmlLocator.label("Music volume")).toHaveValue("80")
        .expect(Locator.text("80%")).toExist()
        .expect(Locator.text("1.5 sec")).toExist()
        .type(HtmlLocator.label("Text speed"), "7")
        .emitted(SettingsScreenEvents.Changed({ preferences: { ...preferences, textSpeed: Infinity } }))
        .type(HtmlLocator.label("Music volume"), "35")
        .emitted(SettingsScreenEvents.Changed({ preferences: { ...preferences, musicVolume: 0.35 } }))
        .type(HtmlLocator.label("Auto-forward pause"), "2.5")
        .emitted(SettingsScreenEvents.Changed({ preferences: { ...preferences, autoDelayMs: 2500 } }))
    }))

  it.effect("offers the game's languages by their own names, and the browser's", () =>
    Effect.gen(function*() {
      const s = yield* HtmlScene.make(DefaultSettingsScreen, { preferences, status: null, languages, ui: english })
      s.expect(HtmlLocator.label("Language")).toHaveValue("")
        .expect(HtmlLocator.role("option", { name: "العربية" })).toHaveAttributes({ lang: "ar-SA", dir: "rtl" })
        .expect(HtmlLocator.role("option", { name: "Same as browser" })).toExist()
        .change(HtmlLocator.label("Language"), { value: "ar-SA" })
        .emitted(SettingsScreenEvents.Changed({ preferences: { ...preferences, language: "ar-SA" } }))
        .change(HtmlLocator.label("Language"), { value: "" })
        .emitted(SettingsScreenEvents.Changed({ preferences: { ...preferences, language: null } }))
    }))

  it.effect("says values the way the interface's language does", () =>
    Effect.gen(function*() {
      const ru5 = yield* HtmlScene.make(DefaultSettingsScreen, { preferences, status: null, languages, ui: russian })
      ru5.expect(Locator.text("40 символов в секунду")).toExist()
      const ar = yield* HtmlScene.make(DefaultSettingsScreen, { preferences, status: null, languages, ui: arabic })
      // Arabic-Indic digits; the percent sign carries an Arabic letter mark (U+061C).
      ar.expect(Locator.text("٨٠٪\u061C")).toExist()
        .expect(Locator.text("٤٠ حرفًا في الثانية")).toExist()
    }))
})

describe("DefaultStage", () => {
  const stage = (bg: string | null, cg: string | null, key: number, kind: "none" | "fade" | "dissolve"): StageData => ({
    bg: bg === null ? null : { src: bg },
    cg: cg === null ? null : { src: cg },
    sprites: [{ id: "me", name: "我", expr: "笑", src: null, at: 0.25, z: 0 }],
    bgm: null,
    transition: { kind, durationMs: 400, key }
  })
  const pictures = Locator.className("sumi-picture")

  it.effect("draws a placeholder for missing sprite art, named in the story's language", () =>
    Effect.gen(function*() {
      const s = yield* HtmlScene.make(DefaultStage, { stage: stage("room.png", null, 1, "dissolve"), locale: "zh-Hans" })
      s.expect(Locator.className("sumi-sprite-missing")).toHaveAttributes({ lang: "zh-Hans" })
        .expect(Locator.className("sumi-sprite-name")).toHaveText("我")
        .expect(Locator.className("sumi-sprite-expr")).toHaveText("笑")
    }))
  it("a transition takes off the pictures it replaces, unless it is instant", () => {
    assert.deepStrictEqual(leavingOf(stage("hall.png", null, 2, "dissolve"), stage("room.png", "cg.png", 1, "none")), [
      { key: "bg:1", transition: 2, layer: "bg", picture: { src: "room.png" }, kind: "dissolve", durationMs: 400, replaced: true },
      { key: "cg:1", transition: 2, layer: "cg", picture: { src: "cg.png" }, kind: "dissolve", durationMs: 400, replaced: false }
    ])
    // The same picture stays; no new transition, or no transition at all, takes nothing off.
    assert.deepStrictEqual(leavingOf(stage("room.png", null, 2, "fade"), stage("room.png", null, 1, "none")), [])
    assert.deepStrictEqual(leavingOf(stage("hall.png", null, 1, "fade"), stage("room.png", null, 1, "fade")), [])
    assert.deepStrictEqual(leavingOf(stage("hall.png", null, 2, "none"), stage("room.png", null, 1, "fade")), [])
  })

  layer(TestHost.layer())("transitions", (it) => {
    // TestHost runs no animations, so the transition settles at once; the
    // browser tests (examples/demo) watch the pictures while it runs.
    it.effect("a picture taken off goes once the stage's animations settle", () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(DefaultStage, { stage: stage("room.png", "cg.png", 1, "dissolve"), locale: "en-US" })
        play.root.setProps({ stage: stage("hall.png", null, 2, "dissolve"), locale: "en-US" })
        yield* play.expect(pictures).toHaveCount(1)
        yield* play.expect(Locator.className("sumi-entering")).toHaveAttributes({
          src: "hall.png",
          class: "sumi-picture sumi-bg sumi-entering sumi-dissolve"
        })
      }))

    it.effect("fade draws the curtain", () =>
      Effect.gen(function*() {
        const play = yield* HtmlPlay.make(DefaultStage, { stage: stage("room.png", null, 1, "fade"), locale: "en-US" })
        play.root.setProps({ stage: stage("hall.png", null, 2, "fade"), locale: "en-US" })
        yield* play.expect(Locator.className("sumi-curtain")).toExist()
      }))
  })
})

describe("withFeatures", () => {
  /** A game's own textbox: only the line. */
  const PlainTextbox = Html.component({ name: "PlainTextbox", props: Textbox.props, model: Schema.Struct({}), message: Schema.Never }).make({
    init: () => ({}),
    update: ($) => $.model,
    view: (h) => h.p.children(h.props.textbox?.text ?? "")
  })

  it.effect("puts what a game gives in place of the default, and keeps the others", () =>
    Effect.gen(function*() {
      const context = yield* Layer.build(withFeatures(Textbox.toLayer(PlainTextbox)))
      assert.strictEqual(Context.get(context, Textbox).component, PlainTextbox)
      assert.strictEqual(Context.get(context, Choices).component, DefaultChoices)
      const defaults = yield* Layer.build(withFeatures())
      assert.strictEqual(Context.get(defaults, Textbox).component, DefaultTextbox)
    }))

  // What a game passes to `run` (here to `layer`, which needs a page to build it): one feature, or several merged.
  // Checked by the compiler only.
  void ((element: HTMLElement) => [
    page(element, { game, stories, features: Textbox.toLayer(PlainTextbox) }),
    page(element, { game, stories, features: Layer.merge(Textbox.toLayer(PlainTextbox), Choices.toLayer(DefaultChoices)) })
  ])
})
