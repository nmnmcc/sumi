/**
 * `@sumi/core/testing`: headless play for tests and tools. An engine whose
 * presentations take no time, with saves in memory, plus helpers to drive it
 * and to walk every branch of a story.
 */
import { Effect, HashSet, Layer, Match, Ref, Stream } from "effect"
import { KeyValueStore } from "effect/persistence"
import type { Character } from "../domain/Character.ts"
import type { Game } from "../domain/Game.ts"
import type { Stories } from "../domain/Story.ts"
import * as StoryIndex from "../domain/StoryIndex.ts"
import type { Menu, ViewModel } from "../domain/View.ts"
import { Engine, type EngineOptions } from "../engine/Engine.ts"
import type { Director } from "../story/Director.ts"

/** An engine for tests: seed 1, presentations that take no time (`instant`), saves in memory. */
export const layer = <S, C extends Record<string, Character>, R>(
  game: Game<S, C, R>,
  stories: Stories<S, Director | R>,
  options: EngineOptions = {}
): Layer.Layer<Engine> =>
  Engine.layer(game, stories, { seed: 1, instant: true, ...options }).pipe(Layer.provide(KeyValueStore.layerMemory))

/** The next view in which the story is not running: waiting, ended or failed. */
export const settled: Effect.Effect<ViewModel, never, Engine> = Engine.use((engine) =>
  engine.view.pipe(
    Stream.filter((view) => view.phase !== "running"),
    Stream.runHead,
    Effect.flatMap(Effect.fromOption),
    Effect.orDie
  )
)

export type Step = "advance" | number

/** Answers one wait per step (advance, or a choice index) and returns the view after the last. */
export const play = Effect.fnUntraced(function*(steps: ReadonlyArray<Step>) {
  const engine = yield* Engine
  for (const step of steps) {
    yield* settled
    yield* step === "advance" ? engine.advance : engine.choose(step)
  }
  return yield* settled
})

export interface Exploration {
  /** Paths that reached the end of the game. */
  readonly endings: number
  /** Paths cut off by `maxDepth` / `maxSteps`. */
  readonly truncated: number
  readonly failures: ReadonlyArray<{ readonly path: ReadonlyArray<number>; readonly message: string }>
  readonly visited: ReadonlyArray<string>
  readonly unvisited: ReadonlyArray<string>
}

/**
 * Starts a new game and walks every enabled choice, depth first, restoring a
 * snapshot before each branch. Reports endings, failures and label coverage.
 */
export const explore = Effect.fnUntraced(function*<S, R>(
  stories: Stories<S, R>,
  options: { readonly maxDepth?: number; readonly maxSteps?: number } = {}
) {
  const engine = yield* Engine
  const maxDepth = options.maxDepth ?? 6
  const maxSteps = options.maxSteps ?? 10_000
  const visited = yield* Ref.make(HashSet.empty<string>())
  const outcome = yield* Ref.make<Omit<Exploration, "visited" | "unvisited">>({ endings: 0, truncated: 0, failures: [] })

  yield* engine.events.pipe(
    Stream.runForEach((event) => event._tag === "LabelEntered" ? Ref.update(visited, HashSet.add(event.target)) : Effect.void),
    Effect.forkScoped({ startImmediately: true })
  )

  const advanceThrough = (steps: number): Effect.Effect<ViewModel, never, Engine> =>
    Effect.flatMap(settled, (view) =>
      view.phase === "waitAdvance" && steps < maxSteps
        ? engine.advance.pipe(Effect.andThen(advanceThrough(steps + 1)))
        : Effect.succeed(view))

  const truncate = Ref.update(outcome, (o) => ({ ...o, truncated: o.truncated + 1 }))

  const branch = Effect.fnUntraced(function*(path: ReadonlyArray<number>, menu: Menu) {
    const here = yield* Effect.flatMap(engine.snapshot, Effect.fromOption).pipe(Effect.orDie)
    for (const [index, choice] of menu.choices.entries()) {
      if (!choice.enabled) continue
      yield* engine.restore(here).pipe(Effect.orDie)
      yield* engine.choose(index)
      yield* walk([...path, index])
    }
  })

  const walk = (path: ReadonlyArray<number>): Effect.Effect<void, never, Engine> =>
    Effect.flatMap(advanceThrough(0), (view) =>
      Match.value(view).pipe(
        Match.when({ phase: "ended" }, () => Ref.update(outcome, (o) => ({ ...o, endings: o.endings + 1 }))),
        Match.when({ phase: "error" }, (v) =>
          Ref.update(outcome, (o) => ({
            ...o,
            failures: [...o.failures, { path, message: v.error?.message ?? "unknown error" }]
          }))),
        Match.when({ phase: "waitChoice" }, (v) => v.menu !== null && path.length < maxDepth ? branch(path, v.menu) : truncate),
        Match.orElse(() => truncate)
      ))

  yield* engine.start()
  yield* walk([])

  const seen = yield* Ref.get(visited)
  const all = StoryIndex.make(stories).labels.map((label) => label.target)
  return {
    ...(yield* Ref.get(outcome)),
    visited: all.filter((target) => HashSet.has(seen, target)),
    unvisited: all.filter((target) => !HashSet.has(seen, target))
  } satisfies Exploration
}, Effect.scoped)
