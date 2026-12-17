/**
 * `@sumi/core`: what hosts (web UI, CLI, tests) and a project's `src/game.ts`
 * use. Compiled stories import `@sumi/core/story` instead.
 */

// Data
export { type CastMember, type Character, defineCharacter, type ExprOf } from "./domain/Character.ts"
export { defineGame, type Game } from "./domain/Game.ts"
export * from "./domain/Save.ts"
export {
  Line as SceneLine,
  Music,
  Picture,
  type Position,
  positions,
  Scene,
  Speaker as SceneSpeaker,
  Sprite as SceneSprite,
  Stage as SceneStage,
  Transition,
  TransitionKind,
  Variant
} from "./domain/Scene.ts"
export { Settings } from "./domain/Settings.ts"
export {
  type CompiledStory,
  type Label,
  type LabelBody,
  LabelFailed,
  Next,
  parseTarget,
  StateMismatch,
  type Stories,
  StoryError,
  targetOf,
  UnknownTarget
} from "./domain/Story.ts"
export { StoryEvent } from "./domain/StoryEvent.ts"
export {
  Arg,
  castName,
  format,
  graphemePrefix,
  graphemes,
  Language,
  speakerName,
  Text,
  templateIn,
  title as gameTitle,
  Translation,
  TranslationEntry
} from "./domain/Text.ts"
export {
  Choice,
  Line,
  Menu,
  Mode,
  Phase,
  Speaker,
  Sprite,
  Stage,
  Textbox,
  ViewError,
  ViewModel
} from "./domain/View.ts"

// Services
export { type AssetNames, Engine, type EngineOptions } from "./engine/Engine.ts"
export { Director } from "./story/Director.ts"
