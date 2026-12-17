/**
 * `@sumi/web`: the browser host (SPEC.md 8). `run` mounts a game; the
 * features are the parts a game can replace, each with its default; the
 * interface catalogs are one directory per locale (`en-US` when none of the
 * player's languages has one); the domain and services are for games that
 * build their own UI on the engine.
 */
export { defaultFeatures, type Features, layer, run, type RunOptions, withFeatures } from "./run.ts"

// Features: contracts and defaults.
export { BacklogScreen, BacklogScreenEvents, DefaultBacklogScreen } from "./components/BacklogScreen.ts"
export { Choices, ChoicesEvents, DefaultChoices } from "./components/Choices.ts"
export { DefaultQuickMenu, QuickMenu, QuickMenuEvents } from "./components/QuickMenu.ts"
export { DefaultSavesScreen, SavesScreen, SavesScreenEvents } from "./components/SavesScreen.ts"
export { DefaultSettingsScreen, SettingsScreen, SettingsScreenEvents } from "./components/SettingsScreen.ts"
export { DefaultStage, Stage } from "./components/Stage.ts"
export { DefaultTextbox, Textbox } from "./components/Textbox.ts"
export { DefaultTitleScreen, TitleScreen, TitleScreenEvents } from "./components/TitleScreen.ts"

// The player.
export {
  Drive,
  ExportSaves,
  ImportSaves,
  LoadGame,
  Player,
  PlayerMessage,
  PlayerNoDeps,
  SaveGame,
  SetPreferences
} from "./components/Player.ts"

// Data.
export { Intent } from "./domain/Intent.ts"
export { Direction, Language } from "./domain/Language.ts"
export * as Locale from "./domain/Locale.ts"
export * as Messages from "./domain/Messages.ts"
export * as Notice from "./domain/Notice.ts"
export * as Preferences from "./domain/Preferences.ts"
export * as SaveFile from "./domain/SaveFile.ts"
export { Overlay, SavesTag, Slot } from "./domain/Saves.ts"

// Interface catalogs.
export { type Catalog, catalogs, fallback } from "./locales/index.ts"

// Services and queries.
export { Audio, type Volumes } from "./audio/Audio.ts"
export { CurrentLocalization } from "./localization/CurrentLocalization.ts"
export { Localization, type LocalizationOptions, type TranslationLoader } from "./localization/Localization.ts"
export { PreferredLanguages } from "./localization/PreferredLanguages.ts"
export { EngineView } from "./engine/EngineView.ts"
export { SaveSlots } from "./engine/SaveSlots.ts"
export { CurrentPreferences } from "./preferences/queries/CurrentPreferences.ts"
export { PreferencesStore } from "./preferences/services/PreferencesStore.ts"
export { ResumeStore } from "./resume/ResumeStore.ts"
export { SaveFiles } from "./saves/SaveFiles.ts"
