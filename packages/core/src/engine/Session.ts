/**
 * One run of the story: from a checkpoint until the story ends or the engine
 * interrupts it (load, rollback, reload). The session is the implementation
 * of the `Director` that story code talks to, and that is where replay lives.
 *
 * Every wait for the player is *durable*: if the timeline already logged an
 * input for this step, the wait resolves from the log at once and nothing is
 * presented; the first step without one goes live and waits for the UI. So
 * "replaying" is never a mode or a flag: it is whether the current step has a
 * logged input.
 */
import {
  Cause,
  Context,
  Data,
  Deferred,
  Duration,
  Effect,
  identity,
  Option,
  PubSub,
  Random,
  Ref,
  Schedule,
  Schema,
  Stream,
  SubscriptionRef,
  type Types
} from "effect"
import type { Character } from "../domain/Character.ts"
import type { Game } from "../domain/Game.ts"
import { type Checkpoint, type Input } from "../domain/Save.ts"
import * as Scene from "../domain/Scene.ts"
import type { Settings } from "../domain/Settings.ts"
import { describe, Jump, LabelFailed, type Next, StateMismatch, StoryError, UnknownTarget } from "../domain/Story.ts"
import type { ResolvedLabel, StoryIndex } from "../domain/StoryIndex.ts"
import type { StoryEvent } from "../domain/StoryEvent.ts"
import * as Text from "../domain/Text.ts"
import * as Timeline from "../domain/Timeline.ts"
import * as View from "../domain/View.ts"
import { Director, type Line, type MenuItem } from "../story/Director.ts"

/** What the UI can resolve while the story waits. */
export type Pending = Data.TaggedEnum<{
  /** A transition, `wait()` or the typewriter: a click cuts it short. */
  Present: { readonly done: Deferred.Deferred<void> }
  Advance: { readonly done: Deferred.Deferred<void> }
  Choose: { readonly menu: ReadonlyArray<View.MenuItem>; readonly done: Deferred.Deferred<number> }
}>
export const Pending = Data.taggedEnum<Pending>()

/** Engine state that sessions read and write. */
export interface Shared<S, R> {
  readonly game: Game<S, Record<string, Character>, R>
  readonly codec: Schema.Codec<S, Schema.Json>
  readonly services: Context.Context<R>
  readonly index: Ref.Ref<StoryIndex<S, Director | R>>
  readonly timeline: Ref.Ref<Timeline.Timeline>
  readonly view: SubscriptionRef.SubscriptionRef<View.State>
  readonly language: SubscriptionRef.SubscriptionRef<Text.Language>
  readonly mode: SubscriptionRef.SubscriptionRef<View.Mode>
  readonly settings: SubscriptionRef.SubscriptionRef<Settings>
  readonly pending: Ref.Ref<Option.Option<Pending>>
  readonly events: PubSub.PubSub<StoryEvent>
  /** See `EngineOptions.instant`. */
  readonly instant: boolean
}

/** The file of the label being run, for targets like `"#anchor"`. */
const CurrentFile = Context.Reference<string>("@sumi/core/engine/CurrentFile", { defaultValue: () => "" })

const isJump = Schema.is(Jump)
const isStoryError = Schema.is(StoryError)

const story = Effect.fnUntraced(function*<S, R>(
  shared: Shared<S, R>,
  from: Checkpoint,
  ready: Deferred.Deferred<void>
) {
  const index = yield* Ref.get(shared.index)
  const scene = yield* Ref.make(from.scene)
  const step = yield* Ref.make(from.step)
  const state = yield* Schema.decodeEffect(shared.codec)(from.state).pipe(
    Effect.mapError((issue) => new StoryError({ reason: new StateMismatch({ target: from.target, issue: issue.message }) }))
  )
  // Story code mutates `$` directly (`$.love += 1`). Decoding built a fresh
  // value that only this fiber holds, and every checkpoint snapshots it
  // through the State schema, so handing it out as mutable is safe.
  const $ = state as Types.DeepMutable<S>

  // -- presentation -------------------------------------------------------------

  const live = Effect.map(
    Effect.all([Ref.get(step), Ref.get(shared.timeline)]),
    ([at, timeline]) => Option.isNone(Timeline.inputAt(timeline, at))
  )

  /** Whether presentations take time now: live, not skipping, and someone is watching. */
  const presenting = Effect.map(
    Effect.all([live, SubscriptionRef.get(shared.mode)]),
    ([isLive, mode]) => isLive && mode !== "skip" && !shared.instant
  )

  const canRollback = Effect.map(Ref.get(shared.timeline), Timeline.canRollback)

  const publish = (f: (view: View.State) => View.State) =>
    Effect.flatMap(Ref.get(scene), (current) => SubscriptionRef.update(shared.view, (v) => f(View.project(current)(v))))

  const update = (f: (scene: Scene.Scene) => Scene.Scene) =>
    Ref.update(scene, f).pipe(Effect.andThen(publish(identity).pipe(Effect.when(live))), Effect.asVoid)

  const emit = (event: StoryEvent) => PubSub.publish(shared.events, event).pipe(Effect.when(live), Effect.asVoid)

  const modeBecomes = (mode: View.Mode) =>
    SubscriptionRef.changes(shared.mode).pipe(Stream.filter((m) => m === mode), Stream.runHead, Effect.asVoid)

  /**
   * Runs a live presentation that a click or switching to skip mode cuts
   * short. Being live, it also ends the replay: `start` / `load` return.
   */
  const skippable = Effect.fnUntraced(function*<A>(effect: Effect.Effect<A>) {
    yield* Deferred.succeed(ready, undefined)
    const done = yield* Deferred.make<void>()
    yield* Ref.set(shared.pending, Option.some(Pending.Present({ done })))
    yield* effect.pipe(
      Effect.raceFirst(Deferred.await(done)),
      Effect.raceFirst(modeBecomes("skip")),
      Effect.ensuring(Ref.set(shared.pending, Option.none()))
    )
  })

  const present = (durationMs: number) =>
    skippable(Effect.sleep(Duration.millis(durationMs))).pipe(
      Effect.when(Effect.map(presenting, (yes) => yes && durationMs > 0)),
      Effect.asVoid
    )

  /** Reveals the textbox `textSpeed` graphemes a second, from none; the line is published with none shown. */
  const typewriter = (length: number, textSpeed: number) =>
    Stream.range(1, length).pipe(
      Stream.schedule(Schedule.spaced(Duration.millis(1000 / textSpeed))),
      Stream.runForEach((n) => SubscriptionRef.update(shared.view, View.reveal(n))),
      skippable,
      Effect.ensuring(SubscriptionRef.update(shared.view, View.reveal(null)))
    )

  // -- durable waits ------------------------------------------------------------

  /** Shows the waiting state; the replay (if any) is over, so `start` / `load` return. */
  const goLive = Effect.fnUntraced(function*(phase: "waitAdvance" | "waitChoice", menu: ReadonlyArray<View.MenuItem> | null) {
    yield* publish(View.waiting(phase, menu, yield* canRollback))
    yield* Deferred.succeed(ready, undefined)
  })

  /**
   * A wait for the player at the next step: answered from the log when the
   * log has a fitting input, otherwise by the UI (and then logged).
   */
  const durable = Effect.fnUntraced(function*<A>(wait: {
    readonly fromLog: (input: Input) => Option.Option<A>
    readonly toLog: (answer: A) => Input
    readonly live: Effect.Effect<A>
  }) {
    const at = yield* Ref.getAndUpdate(step, (n) => n + 1)
    const logged = Option.flatMap(Timeline.inputAt(yield* Ref.get(shared.timeline), at), wait.fromLog)
    if (Option.isSome(logged)) return logged.value
    // Either the log ends here or it no longer fits the story (edited since):
    // drop the rest of it and continue live.
    const timeline = yield* Ref.getAndUpdate(shared.timeline, Timeline.truncate(at))
    if (at < Timeline.end(timeline)) yield* emit({ _tag: "Diverged", step: at })
    const answer = yield* wait.live.pipe(Effect.ensuring(Ref.set(shared.pending, Option.none())))
    yield* Ref.update(shared.timeline, Timeline.record(at, wait.toLog(answer)))
    yield* SubscriptionRef.update(shared.view, View.running)
    return answer
  })

  /** Advances by itself in auto and skip mode, after the delay the settings give. */
  const autoAdvance = (length: number) =>
    SubscriptionRef.changes(shared.mode).pipe(
      Stream.switchMap((mode) =>
        mode === "normal" ? Stream.never : Stream.fromEffect(
          Effect.flatMap(SubscriptionRef.get(shared.settings), (s) =>
            Effect.sleep(Duration.millis(mode === "skip" ? s.skipDelayMs : s.autoDelayMs + s.autoPerCharMs * length)))
        )
      ),
      Stream.runHead,
      Effect.asVoid
    )

  const awaitAdvance = (length: number) =>
    durable<void>({
      fromLog: (input) => input._tag === "Advance" ? Option.some(undefined) : Option.none(),
      toLog: () => ({ _tag: "Advance" }),
      live: Effect.gen(function*() {
        const done = yield* Deferred.make<void>()
        yield* Ref.set(shared.pending, Option.some(Pending.Advance({ done })))
        yield* goLive("waitAdvance", null)
        yield* Deferred.await(done).pipe(Effect.raceFirst(autoAdvance(length)))
      })
    })

  const awaitChoice = (menu: ReadonlyArray<View.MenuItem>) =>
    durable<number>({
      fromLog: (input) =>
        input._tag === "Choose" && menu[input.index]?.enabled === true ? Option.some(input.index) : Option.none(),
      toLog: (index) => ({ _tag: "Choose", index }),
      live: Effect.gen(function*() {
        const done = yield* Deferred.make<number>()
        yield* Ref.set(shared.pending, Option.some(Pending.Choose({ menu, done })))
        yield* goLive("waitChoice", menu)
        return yield* Deferred.await(done)
      })
    })

  // -- the director ---------------------------------------------------------------

  /**
   * Shows a line. Its length, for the typewriter and the auto-advance delay,
   * counts graphemes in the language it is shown in, so no character (a Thai
   * syllable, a Devanagari conjunct, an emoji) is ever shown in part.
   */
  const line = Effect.fnUntraced(function*(spec: Line) {
    const { backlogSize, textSpeed } = yield* SubscriptionRef.get(shared.settings)
    const language = yield* SubscriptionRef.get(shared.language)
    const text = Text.format(spec.text, language)
    const length = Text.graphemes(text, language.locale)
    const typing = (yield* presenting) && Number.isFinite(textSpeed) && length > 0
    yield* Ref.update(scene, Scene.say({ speaker: spec.speaker, text: spec.text, variant: spec.variant }, backlogSize))
    yield* publish(View.reveal(typing ? 0 : null)).pipe(Effect.when(live))
    yield* emit({
      _tag: "LineShown",
      lineId: spec.text.id,
      speaker: spec.speaker === null ? null : Text.format(spec.speaker.name, language),
      text
    })
    if (typing) yield* typewriter(length, textSpeed)
    yield* awaitAdvance(length)
  })

  const menu = Effect.fnUntraced(function*(items: ReadonlyArray<MenuItem>) {
    const shown = items.map((item): View.MenuItem => ({ text: item.text, enabled: item.enabled }))
    const index = yield* awaitChoice(shown)
    const chosen = shown[index]
    const language = yield* SubscriptionRef.get(shared.language)
    yield* emit({ _tag: "ChoiceMade", index, text: chosen === undefined ? "" : Text.format(chosen.text, language) })
    return index
  })

  const resolve = (target: string, from: string) =>
    Effect.fromOption(index.resolve(target, from)).pipe(
      Effect.mapError(() => new StoryError({ reason: new UnknownTarget({ target }) }))
    )

  /**
   * Runs one label; a `Jump` out of it becomes its `Next`. Anything else that
   * goes wrong in story code (a failure, or a `throw`) is a `StoryError`.
   */
  const body = (label: ResolvedLabel<S, Director | R>): Effect.Effect<Next | void, StoryError, Director | R> => {
    const labelFailed = (cause: unknown) => new StoryError({ reason: new LabelFailed({ target: label.target, cause }) })
    return Effect.gen(() => label.body($)).pipe(
      Effect.catch((error) =>
        isJump(error) ? Effect.succeed(error.next) : Effect.fail(isStoryError(error) ? error : labelFailed(error))
      ),
      Effect.catchDefect((defect) => Effect.fail(labelFailed(defect))),
      Effect.provideService(CurrentFile, label.fileKey)
    )
  }

  const follow = (label: ResolvedLabel<S, Director | R>, next: Next | void) =>
    next === undefined
      ? Effect.succeed(index.after(label))
      : next._tag === "End"
      ? Effect.succeedNone
      : Effect.asSome(resolve(next.target, label.fileKey))

  const checkpoint = Effect.fnUntraced(function*(label: ResolvedLabel<S, Director | R>, seed: number) {
    const encoded = yield* Schema.encodeEffect(shared.codec)(state).pipe(
      Effect.mapError((issue) => new StoryError({ reason: new StateMismatch({ target: label.target, issue: issue.message }) }))
    )
    const { maxCheckpoints } = yield* SubscriptionRef.get(shared.settings)
    const taken: Checkpoint = { target: label.target, state: encoded, scene: yield* Ref.get(scene), seed, step: yield* Ref.get(step) }
    yield* Ref.update(shared.timeline, Timeline.checkpoint(taken, maxCheckpoints))
  })

  /**
   * Runs labels from `label` until the chain ends. At top level every label
   * entered is a checkpoint and runs under its own `Random` seed, drawn at
   * the end of the previous label, so a replay from any checkpoint sees the
   * same random numbers. Tail calls go through `flatMap` and stay flat.
   */
  const chain = (
    label: ResolvedLabel<S, Director | R>,
    topLevel: boolean,
    seed: number
  ): Effect.Effect<void, StoryError, Director | R> =>
    emit({ _tag: "LabelEntered", target: label.target }).pipe(
      Effect.andThen(
        topLevel
          ? body(label).pipe(Effect.zip(Random.nextInt), Random.withSeed(seed))
          : Effect.map(body(label), (next) => [next, seed] as const)
      ),
      Effect.flatMap(([next, nextSeed]) =>
        follow(label, next).pipe(
          Effect.flatMap(Option.match({
            onNone: () => Effect.void,
            onSome: (following) =>
              (topLevel ? checkpoint(following, nextSeed) : Effect.void).pipe(
                Effect.andThen(chain(following, topLevel, nextSeed))
              )
          }))
        )
      )
    )

  const call = Effect.fnUntraced(function*(target: string) {
    yield* chain(yield* resolve(target, yield* CurrentFile), false, 0)
  })

  const director: Director["Service"] = Director.of({
    update,
    present,
    line,
    menu,
    emit,
    call: (target) => call(target).pipe(Effect.provideService(Director, director), Effect.provideContext(shared.services)),
    settings: SubscriptionRef.get(shared.settings)
  })

  yield* resolve(from.target, "").pipe(
    Effect.flatMap((start) => chain(start, true, from.seed)),
    Effect.provideService(Director, director),
    Effect.provideContext(shared.services)
  )
  yield* publish(View.ended(yield* canRollback))
  yield* PubSub.publish(shared.events, { _tag: "Ended" })
  yield* Deferred.succeed(ready, undefined)
})

/** Shows a failed story as the error phase; interruption (load, rollback, reload) passes through. */
const failed = <S, R>(shared: Shared<S, R>, ready: Deferred.Deferred<void>) => (cause: Cause.Cause<StoryError>) =>
  Cause.hasInterruptsOnly(cause) ? Effect.interrupt : Effect.gen(function*() {
    const error = Option.match(Cause.findErrorOption(cause), {
      onNone: () => ({ message: Cause.pretty(cause), target: null }),
      onSome: describe
    })
    const canRollback = Timeline.canRollback(yield* Ref.get(shared.timeline))
    yield* SubscriptionRef.update(shared.view, View.failed(error, canRollback))
    yield* PubSub.publish(shared.events, { _tag: "Failed", message: error.message })
    yield* Deferred.succeed(ready, undefined)
  })

/**
 * Runs the story from `from`. `ready` completes once replay is over: at the
 * first live presentation or wait, or when the story ends or fails.
 */
export const run = <S, R>(shared: Shared<S, R>, from: Checkpoint, ready: Deferred.Deferred<void>): Effect.Effect<void> =>
  story(shared, from, ready).pipe(Effect.catchCause(failed(shared, ready)))
