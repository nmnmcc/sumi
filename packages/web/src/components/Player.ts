/**
 * The player: the root of a game's page. It follows the engine's view, shows
 * the features (stage, textbox, menus) and the screens over them, turns what
 * the player does into engine intents, and runs saving, loading, preferences
 * and the save file's export and import.
 *
 * It speaks the interface's language (`Localization`): the root carries its
 * `lang` and `dir`, every feature gets it as `ui`, and what the story shows
 * carries the story's own, which may differ (a story with no translation
 * into the player's language).
 *
 * Keys: Space or Enter on the scene advances (the scene takes focus when
 * clicked, and again after a screen closes or a choice is made, so these
 * keys never also press a focused button); 1–9 choose; PageUp rolls back;
 * the A and S keys switch auto and skip. Digits and letters match the
 * character a key types, and (an enhancement where `KeyboardEvent.code` is
 * supported, which is not Baseline) the key in that place on a US layout:
 * so the keys work on any layout, AZERTY's unshifted digit row or a Cyrillic,
 * Arabic or Thai layout's letters. The screens are native modal dialogs, so
 * the browser closes them on Escape and keeps these keys from the game.
 */
import { Engine, type Menu, SaveError, type ViewModel } from "@sumi/core"
import { Duration, Effect, Layer, Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Command, Component, Subscription, UiSchema } from "effect/ui"
import { Html, HtmlCommand, HtmlFiles, HtmlSubscription } from "effect/ui/html"
import { Intent } from "../domain/Intent.ts"
import type { Localized } from "../domain/Messages.ts"
import * as Notice from "../domain/Notice.ts"
import { Preferences } from "../domain/Preferences.ts"
import { FileUnreadable, fileName, SaveFileError, SaveFileJson, StoreFailed } from "../domain/SaveFile.ts"
import { Overlay, SavesTag, slots } from "../domain/Saves.ts"
import { EngineView } from "../engine/EngineView.ts"
import { SaveSlots } from "../engine/SaveSlots.ts"
import { CurrentLocalization } from "../localization/CurrentLocalization.ts"
import { CurrentPreferences } from "../preferences/queries/CurrentPreferences.ts"
import { PreferencesStore } from "../preferences/services/PreferencesStore.ts"
import { SaveFiles } from "../saves/SaveFiles.ts"
import { BacklogScreen } from "./BacklogScreen.ts"
import { Choices } from "./Choices.ts"
import { QuickMenu } from "./QuickMenu.ts"
import { SavesScreen } from "./SavesScreen.ts"
import { SettingsScreen } from "./SettingsScreen.ts"
import { Stage } from "./Stage.ts"
import { Textbox } from "./Textbox.ts"
import { TitleScreen } from "./TitleScreen.ts"

/** Slots on the saves screen. */
const slotCount = 12

const noticeFor = Duration.seconds(3)

// -- commands -----------------------------------------------------------------

/** Passes an intent to the engine. Intents apply in the order they were made. */
export class Drive extends Command.Service<Drive>()("sumi/Drive", { args: { intent: Intent }, mode: "queue" }) {
  static readonly layer = this.toLayer(Effect.map(Effect.service(Engine), (engine) => ({ intent }) =>
    Intent.match(intent, {
      Start: ({ target }) => engine.start(target ?? undefined),
      Advance: () => engine.advance,
      Choose: ({ index }) => engine.choose(index),
      Rollback: () => engine.rollback(),
      SetMode: ({ mode }) => engine.setMode(mode),
      Stop: () => engine.stop
    })))
}

export class SaveGame extends Command.Service<SaveGame>()("sumi/SaveGame", {
  args: { slot: Schema.String },
  success: Schema.Void,
  error: SaveError,
  invalidates: () => [SavesTag]
}) {
  static readonly layer = this.toLayer(Effect.map(Effect.service(Engine), (engine) => ({ slot }) => engine.save(slot)))
}

export class LoadGame extends Command.Service<LoadGame>()("sumi/LoadGame", {
  args: { slot: Schema.String },
  success: Schema.Void,
  error: SaveError
}) {
  static readonly layer = this.toLayer(Effect.map(Effect.service(Engine), (engine) => ({ slot }) => engine.load(slot)))
}

/** Downloads every save as a save file. The browser never says whether the player kept it. */
export class ExportSaves extends Command.Service<ExportSaves>()("sumi/ExportSaves", {
  success: Schema.Void,
  error: SaveFileError
}) {
  static readonly layer = this.toLayer(Effect.map(Effect.service(SaveFiles), (files) => () =>
    Effect.flatMap(files.export, (file) =>
      HtmlFiles.download(
        new File([Schema.encodeSync(SaveFileJson)(file)], fileName(file.game), { type: "application/json" })
      ))))
}

/** Reads a save file the player chose and writes its saves; succeeds with how many entries. */
export class ImportSaves extends Command.Service<ImportSaves>()("sumi/ImportSaves", {
  args: { file: Schema.instanceOf(File) },
  success: Schema.Int,
  error: SaveFileError,
  invalidates: () => [SavesTag]
}) {
  static readonly layer = this.toLayer(Effect.map(Effect.service(SaveFiles), (files) => ({ file }) =>
    HtmlFiles.readAsText(file).pipe(
      Effect.mapError(() => new SaveFileError({ reason: new FileUnreadable({ name: file.name }) })),
      Effect.flatMap(files.import)
    )))
}

export class SetPreferences extends Command.Service<SetPreferences>()("sumi/SetPreferences", {
  args: { preferences: Preferences },
  success: Schema.Void,
  error: StoreFailed,
  mode: "queue"
}) {
  static readonly layer = this.toLayer(
    Effect.map(Effect.service(PreferencesStore), (store) => ({ preferences }) => store.set(preferences))
  )
}

// -- component ----------------------------------------------------------------

/** What came of the last thing the player did, while it is news; `id` tells notices apart. */
const Shown = Schema.Struct({ id: Schema.Int, notice: Notice.Notice })

export const PlayerMessage = UiSchema.TaggedEnum({
  // The player, on the page.
  ClickedScene: {},
  PressedAdvance: {},
  PressedChoice: { index: Schema.Int },
  PressedRollback: {},
  PressedMode: { mode: Schema.Literals(["auto", "skip"]) },
  ClickedTitle: {},
  ClickedRollback: {},
  // The features.
  StartedTitleScreen: {},
  OpenedOverlay: { overlay: Overlay },
  ChoseChoices: { index: Schema.Int },
  RolledBackQuickMenu: {},
  SwitchedModeQuickMenu: { mode: Schema.Literals(["normal", "auto", "skip"]) },
  PickedSavesScreen: { slot: Schema.String },
  ExportedSavesScreen: {},
  ImportedSavesScreen: { file: Schema.instanceOf(File) },
  ChangedSettingsScreen: { preferences: Preferences },
  ClosedOverlay: {},
  // The commands.
  SucceededSaveGame: { slot: Schema.String },
  SucceededLoadGame: {},
  SucceededImportSaves: { count: Schema.Int },
  SucceededExportSaves: {},
  Failed: { notice: Notice.Notice },
  ExpiredNotice: { id: Schema.Int }
})
export type PlayerMessage = typeof PlayerMessage.Type

const Scene = Html.ref("Scene", "div")
const focusScene = HtmlCommand.focus(Scene, () => Component.noop)

/** A digit 1–9, typed or in the digit row or number pad. */
const digit = /^(?:Digit|Numpad)([1-9])$/

/** The game's keys, outside the scene (which has Space and Enter) and the screens. */
const shortcut = (key: HtmlSubscription.GlobalPayload<Html.KeyPayload>): PlayerMessage | undefined => {
  if (key.composing || key.editable || key.modal || key.repeat || key.ctrl || key.alt || key.meta) return undefined
  const typed = key.key.toLowerCase()
  const n = /^[1-9]$/.test(typed) ? Number(typed) : Number(digit.exec(key.code)?.[1] ?? 0)
  if (n > 0) return PlayerMessage.PressedChoice({ index: n - 1 })
  if (key.key === "PageUp") return PlayerMessage.PressedRollback()
  if (typed === "a" || key.code === "KeyA") return PlayerMessage.PressedMode({ mode: "auto" })
  if (typed === "s" || key.code === "KeyS") return PlayerMessage.PressedMode({ mode: "skip" })
  return undefined
}

export const PlayerNoDeps = Html.component({
  name: "Player",
  props: Schema.Struct({}),
  model: Schema.Struct({ overlay: Schema.NullOr(Overlay), notice: Schema.NullOr(Shown) }),
  message: PlayerMessage,
  queries: {
    view: { query: EngineView, args: () => ({}) },
    localization: { query: CurrentLocalization, args: () => ({}) },
    slots: {
      query: SaveSlots,
      args: ({ model }) => model.overlay === "save" || model.overlay === "load" ? {} : undefined
    },
    preferences: {
      query: CurrentPreferences,
      args: ({ model }) => model.overlay === "settings" ? {} : undefined
    }
  }
}).make({
  init: () => ({ overlay: null, notice: null }),
  update: ($, message) => {
    const drive = (intent: Intent) => $.run(Drive.make({ intent }))
    const notify = (notice: Notice.Notice) => $.evolve({ notice: (last) => ({ id: (last?.id ?? 0) + 1, notice }) })
    const close = () => $.set({ overlay: null, notice: null }).run(focusScene)
    const view = $.queries.view
    const mode = AsyncResult.isSuccess(view) ? view.value.mode : "normal"
    return PlayerMessage.match(message, {
      ClickedScene: () => drive(Intent.Advance()),
      PressedAdvance: () => drive(Intent.Advance()),
      PressedChoice: ({ index }) => drive(Intent.Choose({ index })),
      ChoseChoices: ({ index }) => drive(Intent.Choose({ index })).run(focusScene),
      PressedRollback: () => drive(Intent.Rollback()),
      ClickedRollback: () => drive(Intent.Rollback()).run(focusScene),
      RolledBackQuickMenu: () => drive(Intent.Rollback()),
      PressedMode: ({ mode: pressed }) => drive(Intent.SetMode({ mode: mode === pressed ? "normal" : pressed })),
      SwitchedModeQuickMenu: ({ mode }) => drive(Intent.SetMode({ mode })),
      ClickedTitle: () => drive(Intent.Stop()),
      StartedTitleScreen: () => drive(Intent.Start({ target: null })).run(focusScene),
      // Auto and skip stop while a screen is open.
      OpenedOverlay: ({ overlay }) =>
        mode === "normal"
          ? $.evolve({ overlay })
          : $.evolve({ overlay }).run(Drive.make({ intent: Intent.SetMode({ mode: "normal" }) })),
      ClosedOverlay: close,
      PickedSavesScreen: ({ slot }) =>
        $.model.overlay === "save"
          ? $.run(SaveGame.make({ slot }).pipe(Command.match({
            onSuccess: () => PlayerMessage.SucceededSaveGame({ slot }),
            onFailure: (error) => PlayerMessage.Failed({ notice: Notice.ofSaveError(error) })
          })))
          : $.run(LoadGame.make({ slot }).pipe(Command.match({
            onSuccess: () => PlayerMessage.SucceededLoadGame(),
            onFailure: (error) => PlayerMessage.Failed({ notice: Notice.ofSaveError(error) })
          }))),
      ExportedSavesScreen: () =>
        $.run(ExportSaves.make({}).pipe(Command.match({
          onSuccess: () => PlayerMessage.SucceededExportSaves(),
          onFailure: (error) => PlayerMessage.Failed({ notice: Notice.ofSaveFileError(error) })
        }))),
      ImportedSavesScreen: ({ file }) =>
        $.run(ImportSaves.make({ file }).pipe(Command.match({
          onSuccess: (count) => PlayerMessage.SucceededImportSaves({ count }),
          onFailure: (error) => PlayerMessage.Failed({ notice: Notice.ofSaveFileError(error) })
        }))),
      ChangedSettingsScreen: ({ preferences }) =>
        $.run(SetPreferences.make({ preferences }).pipe(Command.match({
          onSuccess: () => Component.noop,
          onFailure: () => PlayerMessage.Failed({ notice: Notice.Notice.cases.SettingsNotSaved.make({}) })
        }))),
      SucceededSaveGame: ({ slot }) => notify(Notice.Notice.cases.Saved.make({ slot })),
      SucceededLoadGame: () => close(),
      SucceededImportSaves: ({ count }) => notify(Notice.Notice.cases.Imported.make({ count })),
      SucceededExportSaves: () => notify(Notice.Notice.cases.Exported.make({})),
      Failed: ({ notice }) => notify(notice),
      ExpiredNotice: ({ id }) => $.model.notice?.id === id ? $.evolve({ notice: null }) : $.model
    })
  },
  view: (h, model) => {
    const page = (view: ViewModel, { ui, languages }: Localized) => {
      const m = ui.messages
      const locale = view.locale

      // A feature's implementation is still being built, or failed to build.
      const fallback = (result: AsyncResult.AsyncResult<never, unknown>) =>
        AsyncResult.isFailure(result)
          ? h.p.class("sumi-failed").attr("role", "alert").children(m.partFailed)
          : h.div.class("sumi-pending")

      const scene = h.div.ref(Scene).class("sumi-scene").attrs({ tabindex: "0", "aria-label": m.scene })
        .on("click", PlayerMessage.ClickedScene())
        .on("keydown", ({ key }) => key === " " || key === "Enter" ? PlayerMessage.PressedAdvance() : undefined, {
          preventDefault: true
        })
        .children(
          Stage.render(h, { props: { stage: view.stage, locale }, fallback }),
          view.phase !== "idle" && Textbox.render(h, { props: { textbox: view.textbox, locale, ui }, fallback })
        )

      const choices = (menu: Menu) =>
        Choices.render(h, {
          props: { menu, locale, ui },
          onEmit: { Chose: ({ index }) => PlayerMessage.ChoseChoices({ index }) },
          fallback
        })

      const playing = [
        view.menu !== null && choices(view.menu),
        view.phase === "ended" &&
        h.div.class("sumi-ended").children(
          h.p(m.theEnd),
          h.button.on("click", PlayerMessage.ClickedTitle()).children(m.backToTitle)
        ),
        view.error !== null &&
        h.div.class("sumi-error").attr("role", "alert").children(
          h.p(m.storyFailed),
          // For whoever writes the story: as the engine reports it, not translated.
          h.pre.class("sumi-error-message").attrs({ lang: "en", dir: "ltr" }).children(view.error.message),
          view.error.target !== null && h.p.class("sumi-error-target").attr("dir", "ltr").children(view.error.target),
          view.canRollback && h.button.on("click", PlayerMessage.ClickedRollback()).children(m.rollback)
        ),
        QuickMenu.render(h, {
          props: { mode: view.mode, canRollback: view.canRollback, ui },
          onEmit: {
            RolledBack: () => PlayerMessage.RolledBackQuickMenu(),
            SwitchedMode: ({ mode }) => PlayerMessage.SwitchedModeQuickMenu({ mode }),
            Opened: ({ overlay }) => PlayerMessage.OpenedOverlay({ overlay }),
            LeftForTitle: () => PlayerMessage.ClickedTitle()
          },
          fallback
        })
      ]

      const title = TitleScreen.render(h, {
        props: { title: view.title, locale, ui },
        onEmit: {
          Started: () => PlayerMessage.StartedTitleScreen(),
          Opened: ({ overlay }) => PlayerMessage.OpenedOverlay({ overlay })
        },
        fallback
      })

      // While a screen's data loads, or when it can't: a dialog of its own.
      const placeholder = (label: string) =>
        h.dialog.modal(true).class("sumi-screen", "sumi-placeholder").attr("aria-label", label)
          .on("cancel", PlayerMessage.ClosedOverlay())
      const loading = (label: string, text: string) => placeholder(label).attr("aria-busy", "true").children(h.p(text))
      const unreadable = (label: string, text: string) =>
        placeholder(label).children(
          h.p.attr("role", "alert").children(text),
          h.button.on("click", PlayerMessage.ClosedOverlay()).children(m.close)
        )
      const status = model.notice === null ? null : Notice.toText(ui, model.notice.notice)

      const overlay = (overlay: Overlay) => {
        switch (overlay) {
          case "backlog":
            return BacklogScreen.render(h, {
              props: { backlog: view.backlog, locale, ui },
              onEmit: { Closed: () => PlayerMessage.ClosedOverlay() },
              fallback
            })
          case "settings":
            return AsyncResult.match(h.queries.preferences, {
              onInitial: () => loading(m.settings, m.loadingSettings),
              onFailure: () => unreadable(m.settings, m.settingsUnreadable),
              onSuccess: ({ value }) =>
                SettingsScreen.render(h, {
                  props: { preferences: value, status, languages, ui },
                  onEmit: {
                    Changed: ({ preferences }) => PlayerMessage.ChangedSettingsScreen({ preferences }),
                    Closed: () => PlayerMessage.ClosedOverlay()
                  },
                  fallback
                })
            })
          case "save":
          case "load": {
            const label = overlay === "save" ? m.save : m.load
            return AsyncResult.match(h.queries.slots, {
              onInitial: () => loading(label, m.loadingSaves),
              onFailure: () => unreadable(label, m.savesUnreadable),
              onSuccess: ({ value }) =>
                SavesScreen.render(h, {
                  key: overlay,
                  props: { action: overlay, slots: slots(value, slotCount), status, locale, ui },
                  onEmit: {
                    Picked: ({ slot }) => PlayerMessage.PickedSavesScreen({ slot }),
                    Exported: () => PlayerMessage.ExportedSavesScreen(),
                    Imported: ({ file }) => PlayerMessage.ImportedSavesScreen({ file }),
                    Closed: () => PlayerMessage.ClosedOverlay()
                  },
                  fallback
                })
            })
          }
        }
      }

      return h.div.class("sumi-player", `sumi-${view.phase}`, `sumi-mode-${view.mode}`).attrs({ lang: ui.locale, dir: ui.dir })
        .children(
          scene,
          view.phase === "idle" ? title : playing,
          model.overlay !== null && overlay(model.overlay),
          // A result that arrives after its screen closed. While a screen is
          // open, the page under it is inert, so the screen shows the status.
          h.p.class("sumi-notice").attr("role", "status").children(model.overlay === null ? status ?? "" : "")
        )
    }

    const view = h.queries.view
    const localization = h.queries.localization
    if (AsyncResult.isSuccess(localization)) {
      const { ui } = localization.value
      if (AsyncResult.isSuccess(view)) return page(view.value, localization.value)
      if (AsyncResult.isFailure(view)) {
        return h.div.class("sumi-player").attrs({ lang: ui.locale, dir: ui.dir }).children(
          h.p.attr("role", "alert").children(ui.messages.engineFailed)
        )
      }
    }
    // Until the engine and the interface's words are there.
    return h.div.class("sumi-player").attr("aria-busy", "true")
  },
  subscriptions: ({ model }) => [
    model.overlay === null && HtmlSubscription.onDocument("keydown", shortcut, { preventDefault: true }),
    model.notice !== null &&
    Subscription.make("notice", model.notice.id, (id) =>
      Stream.fromEffect(Effect.as(Effect.sleep(noticeFor), PlayerMessage.ExpiredNotice({ id }))))
  ]
})

/** The player with its commands and queries; needs the engine, the stores and the features. */
export const Player = PlayerNoDeps.pipe(
  Component.provide(Layer.mergeAll(
    Drive.layer,
    SaveGame.layer,
    LoadGame.layer,
    ExportSaves.layer,
    ImportSaves.layer,
    SetPreferences.layer,
    EngineView.layer,
    CurrentLocalization.layer,
    SaveSlots.layer,
    CurrentPreferences.layer
  ))
)
