/**
 * Runs a game in the page (SPEC.md 8): mounts the player in an element with
 * the engine, the browser's store, audio and the features, and connects them.
 */
import { BrowserKeyValueStore, IndexedDb } from "@effect/platform-browser"
import { type Character, type Director, Engine, type Game, type Stories } from "@sumi/core"
import { Cause, Effect, type Fiber, Layer, Option, Stream } from "effect"
import { KeyValueStore } from "effect/persistence"
import { BrowserHost } from "effect/ui/html"
import { Audio } from "./audio/Audio.ts"
import { BacklogScreen, DefaultBacklogScreen } from "./components/BacklogScreen.ts"
import { Choices, DefaultChoices } from "./components/Choices.ts"
import { Player } from "./components/Player.ts"
import { DefaultQuickMenu, QuickMenu } from "./components/QuickMenu.ts"
import { DefaultSavesScreen, SavesScreen } from "./components/SavesScreen.ts"
import { DefaultSettingsScreen, SettingsScreen } from "./components/SettingsScreen.ts"
import { DefaultStage, Stage } from "./components/Stage.ts"
import { DefaultTextbox, Textbox } from "./components/Textbox.ts"
import { DefaultTitleScreen, TitleScreen } from "./components/TitleScreen.ts"
import { type Preferences, toSettings } from "./domain/Preferences.ts"
import { showCannotStart } from "./locales/bootstrap.ts"
import type { Catalog } from "./locales/index.ts"
import { Localization, type TranslationLoader } from "./localization/Localization.ts"
import { PreferredLanguages } from "./localization/PreferredLanguages.ts"
import { PreferencesStore } from "./preferences/services/PreferencesStore.ts"
import { ResumeStore } from "./resume/ResumeStore.ts"
import { SaveFiles } from "./saves/SaveFiles.ts"

/** Every part of the page a game can replace. */
export type Features =
  | Stage
  | Textbox
  | Choices
  | QuickMenu
  | SavesScreen
  | BacklogScreen
  | SettingsScreen
  | TitleScreen

export const defaultFeatures: Layer.Layer<Features> = Layer.mergeAll(
  Stage.toLayer(DefaultStage),
  Textbox.toLayer(DefaultTextbox),
  Choices.toLayer(DefaultChoices),
  QuickMenu.toLayer(DefaultQuickMenu),
  SavesScreen.toLayer(DefaultSavesScreen),
  BacklogScreen.toLayer(DefaultBacklogScreen),
  SettingsScreen.toLayer(DefaultSettingsScreen),
  TitleScreen.toLayer(DefaultTitleScreen)
)

/**
 * The features: the defaults, with any a game gives in their place, such as
 * `Textbox.toLayer(MyTextbox)` or several merged.
 */
export const withFeatures = <F extends Features>(replacements?: Layer.Layer<F>): Layer.Layer<Features> =>
  replacements === undefined ? defaultFeatures : Layer.merge(defaultFeatures, replacements)

export interface RunOptions<S, C extends Record<string, Character>, R, F extends Features = Features> {
  readonly game: Game<S, C, R>
  readonly stories: Stories<S, Director | R>
  /** New story code from hot reload: `updates` of `virtual:sumi/stories`. */
  readonly updates?: Stream.Stream<Stories.Any>
  /** Features replacing the defaults, such as `Textbox.toLayer(MyTextbox)` (see `withFeatures`). */
  readonly features?: Layer.Layer<F>
  /**
   * The story's translations by locale (BCP 47), each loaded when chosen:
   * `{ ja: () => import("../locales/ja/story.json").then((m) => m.default) }`.
   * The game's own language (`game.locale`) needs none.
   */
  readonly translations?: Readonly<Record<string, TranslationLoader>>
  /** Interface catalogs by locale, added to the ones Sumi comes with or replacing one. */
  readonly catalogs?: Readonly<Record<string, Catalog>>
}

/** Saves and preferences: IndexedDB, shared by every game file the browser opens (SPEC.md 8.2). */
export const browserStore: Layer.Layer<KeyValueStore.KeyValueStore, KeyValueStore.KeyValueStoreError> =
  BrowserKeyValueStore.layerIndexedDb({ database: "sumi" }).pipe(Layer.provide(IndexedDb.layerWindow))

/** The player's preferences, applied to the engine and the speakers now and whenever they change. */
const applyPreferences = Layer.effectDiscard(Effect.gen(function*() {
  const engine = yield* Engine
  const audio = yield* Audio
  const preferences = yield* PreferencesStore
  const apply = (current: Preferences) =>
    Effect.andThen(engine.configure(toSettings(current)), audio.setVolumes(current))
  yield* apply(yield* preferences.current)
  yield* preferences.changes.pipe(Stream.runForEach(apply), Effect.forkScoped)
}))

/** Hot reload: new story code replaces the running code, which replays to where the player is. */
const followUpdates = (updates: Stream.Stream<Stories.Any>) =>
  Layer.effectDiscard(Effect.gen(function*() {
    const engine = yield* Engine
    yield* updates.pipe(Stream.runForEach(engine.reload), Effect.forkScoped)
  }))

/** The page speaks the interface's language, and its title is the game's title in the story's. */
const followDocument = Layer.effectDiscard(Effect.gen(function*() {
  const localization = yield* Localization
  const engine = yield* Engine
  yield* localization.changes.pipe(
    Stream.runForEach(({ ui }) =>
      Effect.sync(() => {
        document.documentElement.lang = ui.locale
        document.documentElement.dir = ui.dir
      })
    ),
    Effect.forkScoped
  )
  yield* engine.view.pipe(
    Stream.map((view) => view.title),
    Stream.changes,
    Stream.runForEach((title) => Effect.sync(() => { document.title = title })),
    Effect.forkScoped
  )
}))

/**
 * Where the page starts: `?start=<target>` (URL-encoded) starts a new game
 * there, as VS Code's "play from here" does; otherwise the tab goes back to
 * where it was before the page reloaded; otherwise the title screen. Every
 * wait point is remembered for the next reload, and leaving for the title
 * forgets it.
 */
const resume = Layer.effectDiscard(Effect.gen(function*() {
  const engine = yield* Engine
  const store = yield* ResumeStore
  const start = new URLSearchParams(location.search).get("start")
  if (start !== null) {
    yield* engine.start(start)
  } else {
    const saved = yield* store.get
    if (Option.isSome(saved)) yield* engine.restore(saved.value).pipe(Effect.catch(() => store.clear))
  }
  yield* engine.view.pipe(
    Stream.filter((view) => view.phase !== "running" && view.phase !== "error"),
    Stream.runForEach((view) =>
      view.phase === "idle"
        ? store.clear
        : Effect.flatMap(engine.snapshot, Option.match({ onNone: () => store.clear, onSome: store.set }))
    ),
    Effect.forkScoped
  )
}))

/** How saves name assets: as a single-file game's boot script names its parts (SPEC.md 7.1), else by URL. */
const assetNames = () => globalThis.__sumiAssetNames === undefined ? {} : { assets: globalThis.__sumiAssetNames }

/** The page as a Layer: everything `run` launches. */
export const layer = <S, C extends Record<string, Character>, R, F extends Features = never>(
  element: HTMLElement,
  options: RunOptions<S, C, R, F>
): Layer.Layer<never, KeyValueStore.KeyValueStoreError> => {
  const { game } = options
  return Layer.suspend(() => BrowserHost.mount(Player, {}, element)).pipe(
    Layer.provide(withFeatures(options.features)),
    Layer.provide(Layer.mergeAll(applyPreferences, followUpdates(options.updates ?? Stream.empty), resume, followDocument)),
    Layer.provideMerge(
      Localization.layer(game, { catalogs: options.catalogs, translations: options.translations }).pipe(
        Layer.provide(PreferredLanguages.layerNavigator)
      )
    ),
    Layer.provideMerge(Layer.mergeAll(
      PreferencesStore.layer(game),
      SaveFiles.layer(game.id),
      Audio.layer,
      ResumeStore.layerSessionStorage(game.id)
    )),
    Layer.provideMerge(Engine.layer(game, options.stories, assetNames())),
    Layer.provide(browserStore)
  )
}

/**
 * Runs the game in `element` until the returned fiber is interrupted. A game
 * that can't start says why in the element.
 */
export const run = <S, C extends Record<string, Character>, R, F extends Features = never>(
  element: HTMLElement,
  options: RunOptions<S, C, R, F>
): Fiber.Fiber<never, never> =>
  Layer.launch(layer(element, options)).pipe(
    Effect.catchCause((cause) =>
      Effect.logError("The game could not start", cause).pipe(
        Effect.andThen(Effect.sync(() => showCannotStart(element, navigator.languages, Cause.pretty(cause)))),
        Effect.andThen(Effect.never)
      )
    ),
    Effect.runFork
  )
