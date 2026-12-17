/**
 * The engine a host (web UI, terminal, tests) drives: a view model to render,
 * story events to react to, and intents. It owns the replay timeline and runs
 * one story session at a time; starting, loading, rolling back and reloading
 * all come down to "replace the session with one replaying from a checkpoint".
 */
import {
  Array as Arr,
  Clock,
  Context,
  Deferred,
  Effect,
  FiberHandle,
  identity,
  Layer,
  Option,
  Order,
  PubSub,
  Random,
  Ref,
  Schema,
  Semaphore,
  Stream,
  SubscriptionRef
} from "effect"
import { KeyValueStore } from "effect/persistence"
import type { Character } from "../domain/Character.ts"
import type { Game } from "../domain/Game.ts"
import {
  type Checkpoint,
  EmptySlot,
  NothingToSave,
  OtherGame,
  SaveData,
  SaveError,
  type SaveSlot,
  StorageFailed
} from "../domain/Save.ts"
import * as Scene from "../domain/Scene.ts"
import type { Settings } from "../domain/Settings.ts"
import type { Stories } from "../domain/Story.ts"
import * as StoryIndex from "../domain/StoryIndex.ts"
import type { StoryEvent } from "../domain/StoryEvent.ts"
import * as Text from "../domain/Text.ts"
import * as Timeline from "../domain/Timeline.ts"
import * as View from "../domain/View.ts"
import type { Director } from "../story/Director.ts"
import * as Session from "./Session.ts"

/**
 * How saves name pictures, sprites and music (SPEC.md 4.2). A host whose
 * asset URLs last only as long as the page, like the single-file game's
 * Blob URLs (7.1), gives each asset a lasting name to save, and finds its
 * URL in the page again when loading. Without it, saves keep URLs as they are.
 */
export interface AssetNames {
  /** The lasting name of the asset at `url`; `url` itself if it needs none. */
  readonly nameOf: (url: string) => string
  /** The URL in this page of the asset called `name`; `name` itself if it is not such a name. */
  readonly urlOf: (name: string) => string
}

export interface EngineOptions {
  /** Seed for new games; random when omitted. */
  readonly seed?: number
  readonly settings?: Partial<Settings>
  /** The language to show the game in; the one it is written in when omitted. */
  readonly language?: Text.Language
  /**
   * Presentations take no time: lines show whole, transitions and `wait()`
   * end at once. For play without a screen (tests, the CLI), where a pause
   * would only hold up the run.
   */
  readonly instant?: boolean
  readonly assets?: AssetNames
}

export class Engine extends Context.Service<Engine, {
  /** The view model, current value first, then every change. */
  readonly view: Stream.Stream<View.ViewModel>
  readonly current: Effect.Effect<View.ViewModel>
  readonly events: Stream.Stream<StoryEvent>
  /** Starts a new game at `target` (default: the game's start). */
  start(target?: string): Effect.Effect<void>
  /** Ends the game: back to `idle` with an empty stage and normal mode, as before `start`. */
  readonly stop: Effect.Effect<void>
  /** Finishes the typewriter / transition, or advances past the current line. */
  readonly advance: Effect.Effect<void>
  /** Takes an enabled choice of the current menu; anything else is ignored. */
  choose(index: number): Effect.Effect<void>
  /** Steps back through the last `steps` inputs (default 1). */
  rollback(steps?: number): Effect.Effect<void>
  setMode(mode: View.Mode): Effect.Effect<void>
  configure(settings: Partial<Settings>): Effect.Effect<void>
  /** Shows everything (the screen, the backlog, save previews) in `language` from now on. */
  setLanguage(language: Text.Language): Effect.Effect<void>
  /** The current position as save data (none before a game starts). */
  readonly snapshot: Effect.Effect<Option.Option<SaveData>>
  restore(save: SaveData): Effect.Effect<void, SaveError>
  save(slot: string): Effect.Effect<void, SaveError>
  load(slot: string): Effect.Effect<void, SaveError>
  /** Saved slots, newest first. */
  readonly saves: Effect.Effect<ReadonlyArray<SaveSlot>, SaveError>
  /** Swaps in new story code (hot reload) and replays back to the current position. */
  reload(stories: Stories.Any): Effect.Effect<void>
}>()("@sumi/core/engine/Engine") {
  /** The engine for `game`; saves go to the `KeyValueStore` under `sumi/<game id>/saves/`. */
  static readonly layer = <S, C extends Record<string, Character>, R>(
    game: Game<S, C, R>,
    stories: Stories<S, Director | R>,
    options: EngineOptions = {}
  ): Layer.Layer<Engine, never, KeyValueStore.KeyValueStore> => Layer.effect(Engine, make(game, stories, options))
}

const storageFailed = (cause: unknown) => new SaveError({ reason: new StorageFailed({ cause }) })

const newestFirst = Order.mapInput(Order.flip(Order.Number), (slot: SaveSlot) => slot.savedAt)

const make = Effect.fnUntraced(function*<S, C extends Record<string, Character>, R>(
  game: Game<S, C, R>,
  stories: Stories<S, Director | R>,
  options: EngineOptions
) {
  const assets: AssetNames = options.assets ?? { nameOf: identity, urlOf: identity }
  const store = KeyValueStore.toSchemaStore(
    KeyValueStore.prefix(yield* KeyValueStore.KeyValueStore, `sumi/${game.id}/saves/`),
    SaveData
  )
  const events = yield* PubSub.unbounded<StoryEvent>()
  yield* Effect.addFinalizer(() => PubSub.shutdown(events))

  const shared: Session.Shared<S, R> = {
    game,
    codec: Schema.toCodecJson(game.state),
    services: yield* Layer.build(game.layer),
    index: yield* Ref.make(StoryIndex.make(stories)),
    timeline: yield* Ref.make(Timeline.empty),
    view: yield* SubscriptionRef.make(View.initial),
    language: yield* SubscriptionRef.make(options.language ?? { locale: game.locale, translation: {} }),
    mode: yield* SubscriptionRef.make<View.Mode>("normal"),
    settings: yield* SubscriptionRef.make<Settings>({ ...game.settings, ...options.settings }),
    pending: yield* Ref.make(Option.none<Session.Pending>()),
    events,
    instant: options.instant ?? false
  }
  const session = yield* FiberHandle.make<void>()
  const exclusive = (yield* Semaphore.make(1)).withPermits(1)

  /** Replaces the running session with one starting at `from`; returns once it is live again. */
  const launch = Effect.fnUntraced(function*(from: Checkpoint) {
    const ready = yield* Deferred.make<void>()
    yield* FiberHandle.clear(session)
    yield* Ref.set(shared.pending, Option.none())
    yield* SubscriptionRef.update(shared.view, View.running)
    yield* FiberHandle.run(session, Session.run(shared, from, ready))
    yield* Deferred.await(ready)
  })

  const startAt = Effect.fnUntraced(function*(target: string) {
    const seed = options.seed ?? (yield* Random.nextInt)
    const state = yield* Schema.encodeEffect(shared.codec)(game.initial).pipe(Effect.orDie)
    const checkpoint: Checkpoint = { target, state, scene: Scene.empty, seed, step: 0 }
    yield* Ref.set(shared.timeline, Timeline.start(checkpoint))
    yield* launch(checkpoint)
  })

  /** Replays the timeline to `step` from the newest checkpoint before it that still resolves. */
  const replayTo = Effect.fnUntraced(function*(step: number) {
    const index = yield* Ref.get(shared.index)
    const rewound = Timeline.rewind(step, (cp) => Option.isSome(index.resolve(cp.target)))(yield* Ref.get(shared.timeline))
    if (Option.isNone(rewound)) return yield* startAt(game.start)
    const [checkpoint, timeline] = rewound.value
    yield* Ref.set(shared.timeline, timeline)
    yield* launch(checkpoint)
  })

  const resolvePending = (f: (pending: Session.Pending) => Effect.Effect<void>) =>
    Effect.flatMap(Ref.get(shared.pending), Option.match({ onNone: () => Effect.void, onSome: f }))

  const answer = <A>(done: Deferred.Deferred<A>, value: A) =>
    SubscriptionRef.update(shared.view, View.running).pipe(Effect.andThen(Deferred.succeed(done, value)), Effect.asVoid)

  const snapshot = Effect.gen(function*() {
    const timeline = yield* Ref.get(shared.timeline)
    const { scene } = yield* SubscriptionRef.get(shared.view)
    const savedAt = yield* Clock.currentTimeMillis
    return Option.map(Timeline.toSave(timeline), ({ checkpoint, inputs }): SaveData => ({
      version: 2,
      gameId: game.id,
      checkpoint: { ...checkpoint, scene: Scene.mapSources(assets.nameOf)(checkpoint.scene) },
      inputs,
      savedAt,
      preview: scene.textbox?.text ?? null
    }))
  })

  const restore = Effect.fnUntraced(function*(saved: SaveData) {
    if (saved.gameId !== game.id) return yield* new SaveError({ reason: new OtherGame({ gameId: saved.gameId }) })
    const save = { ...saved, checkpoint: { ...saved.checkpoint, scene: Scene.mapSources(assets.urlOf)(saved.checkpoint.scene) } }
    yield* Ref.set(shared.timeline, Timeline.fromSave(save))
    yield* launch(save.checkpoint)
  })

  const localize = View.localize(Text.title(game.title))

  return Engine.of({
    view: Stream.zipLatest(SubscriptionRef.changes(shared.view), SubscriptionRef.changes(shared.language)).pipe(
      Stream.map(([state, language]) => localize(state, language))
    ),
    current: Effect.map(
      Effect.all([SubscriptionRef.get(shared.view), SubscriptionRef.get(shared.language)]),
      ([state, language]) => localize(state, language)
    ),
    events: Stream.fromPubSub(events),
    start: Effect.fn("Engine.start")(function*(target?: string) {
      yield* exclusive(startAt(target ?? game.start))
    }),
    stop: exclusive(Effect.gen(function*() {
      yield* FiberHandle.clear(session)
      yield* Ref.set(shared.pending, Option.none())
      yield* Ref.set(shared.timeline, Timeline.empty)
      yield* SubscriptionRef.set(shared.mode, "normal")
      yield* SubscriptionRef.set(shared.view, View.initial)
    })).pipe(Effect.withSpan("Engine.stop")),
    advance: resolvePending(Session.Pending.$match({
      Present: ({ done }) => Deferred.succeed(done, undefined).pipe(Effect.asVoid),
      Advance: ({ done }) => answer(done, undefined),
      Choose: () => Effect.void
    })).pipe(Effect.withSpan("Engine.advance")),
    choose: Effect.fn("Engine.choose")(function*(index: number) {
      yield* resolvePending(Session.Pending.$match({
        Present: () => Effect.void,
        Advance: () => Effect.void,
        Choose: ({ menu, done }) => menu[index]?.enabled === true ? answer(done, index) : Effect.void
      }))
    }),
    rollback: Effect.fn("Engine.rollback")(function*(steps = 1) {
      yield* exclusive(Effect.gen(function*() {
        const timeline = yield* Ref.get(shared.timeline)
        const step = Math.max(Timeline.oldest(timeline), Timeline.end(timeline) - steps)
        if (step < Timeline.end(timeline)) yield* replayTo(step)
      }))
    }),
    setMode: Effect.fn("Engine.setMode")(function*(mode: View.Mode) {
      yield* SubscriptionRef.set(shared.mode, mode)
      yield* SubscriptionRef.update(shared.view, View.withMode(mode))
    }),
    configure: Effect.fn("Engine.configure")(function*(settings: Partial<Settings>) {
      yield* SubscriptionRef.update(shared.settings, (current) => ({ ...current, ...settings }))
    }),
    setLanguage: Effect.fn("Engine.setLanguage")(function*(language: Text.Language) {
      yield* SubscriptionRef.set(shared.language, language)
    }),
    snapshot,
    restore: Effect.fn("Engine.restore")(function*(save: SaveData) {
      yield* exclusive(restore(save))
    }),
    save: Effect.fn("Engine.save")(function*(slot: string) {
      const data = yield* snapshot
      if (Option.isNone(data)) return yield* new SaveError({ reason: new NothingToSave() })
      yield* store.set(slot, data.value).pipe(Effect.mapError(storageFailed))
    }),
    load: Effect.fn("Engine.load")(function*(slot: string) {
      const save = yield* store.get(slot).pipe(Effect.mapError(storageFailed))
      if (Option.isNone(save)) return yield* new SaveError({ reason: new EmptySlot({ slot }) })
      yield* exclusive(restore(save.value))
    }),
    saves: Effect.gen(function*() {
      const language = yield* SubscriptionRef.get(shared.language)
      const slots = yield* Effect.forEach(yield* store.keys, (slot) =>
        Effect.map(
          store.get(slot),
          Option.map(({ savedAt, preview }): SaveSlot => ({
            slot,
            savedAt,
            preview: preview === null ? null : Text.format(preview, language)
          }))
        ))
      return Arr.sort(Arr.getSomes(slots), newestFirst)
    }).pipe(Effect.mapError(storageFailed), Effect.withSpan("Engine.saves")),
    reload: Effect.fn("Engine.reload")(function*(next: Stories.Any) {
      yield* exclusive(Effect.gen(function*() {
        yield* Ref.set(shared.index, StoryIndex.make(next))
        const timeline = yield* Ref.get(shared.timeline)
        if (timeline.checkpoints.length > 0) yield* replayTo(Timeline.end(timeline))
      }))
    })
  })
})
