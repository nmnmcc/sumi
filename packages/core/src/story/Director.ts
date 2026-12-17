/**
 * The one service story code talks to. Every primitive (`say`, `show`,
 * `menu`, ...) is a thin Effect over it. The engine implements it anew for
 * each run of the story (see `engine/Session.ts`), which is how live play,
 * replay and tests share the same story code.
 */
import { Context, type Effect } from "effect"
import type { Scene, Speaker, Variant } from "../domain/Scene.ts"
import type { Settings } from "../domain/Settings.ts"
import type { StoryError } from "../domain/Story.ts"
import type { StoryEvent } from "../domain/StoryEvent.ts"
import type { Text } from "../domain/Text.ts"

/** A line to show. */
export interface Line {
  readonly text: Text
  readonly speaker: Speaker | null
  readonly variant: Variant
}

/** An item of a menu to show. */
export interface MenuItem {
  readonly text: Text
  readonly enabled: boolean
}

export class Director extends Context.Service<Director, {
  /** Applies a pure change to what is on screen. */
  update(f: (scene: Scene) => Scene): Effect.Effect<void>
  /** Waits for a presentation (transition, `wait()`); instant while replaying or skipping, cut short by a click. */
  present(durationMs: number): Effect.Effect<void>
  /** Shows a line and waits until the player advances. */
  line(line: Line): Effect.Effect<void>
  /** Shows a menu and resolves with the chosen index. */
  menu(items: ReadonlyArray<MenuItem>): Effect.Effect<number>
  /** Publishes an event; dropped while replaying. */
  emit(event: StoryEvent): Effect.Effect<void>
  /** Runs the label chain at `target` until it ends, then returns. */
  call(target: string): Effect.Effect<void, StoryError>
  readonly settings: Effect.Effect<Settings>
}>()("@sumi/core/story/Director") {}
