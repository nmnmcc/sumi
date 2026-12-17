/**
 * Stage directions available unqualified in every story (the compiler imports
 * exactly `PRELUDE_NAMES`). Each one is a small Effect over the `Director`.
 */
import { Duration, Effect, flow } from "effect"
import { type CastMember, spriteOf } from "../domain/Character.ts"
import * as Scene from "../domain/Scene.ts"
import * as Text from "../domain/Text.ts"
import { Jump, type Next, type StoryError } from "../domain/Story.ts"
import { Director } from "./Director.ts"

export { PRELUDE_NAMES } from "./names.ts"

export interface PictureOptions {
  readonly transition?: Scene.TransitionKind
  readonly durationMs?: number
}

/** Puts a character on stage (or changes its expression / position). */
export const show: <Expr extends string>(
  who: CastMember<Expr>,
  expr?: NoInfer<Expr>,
  at?: Scene.Position
) => Effect.Effect<void, never, Director> = Effect.fnUntraced(
  function*(who: CastMember, expr?: string, at?: Scene.Position) {
    const director = yield* Director
    const shown = expr ?? who.defaultExpr
    yield* director.update(
      Scene.show(
        { id: who.id, name: Text.castName(who.id, who.name), expr: shown, src: spriteOf(who, shown) },
        at === undefined ? null : Scene.positionOf(at)
      )
    )
  }
)

export const hide = (who: CastMember): Effect.Effect<void, never, Director> =>
  Director.use((director) => director.update(Scene.hide(who.id)))

const picture = (set: (picture: Scene.Picture | null) => (scene: Scene.Scene) => Scene.Scene) =>
  Effect.fnUntraced(function*(src: string | null, options?: PictureOptions) {
    const director = yield* Director
    const settings = yield* director.settings
    const durationMs = options?.durationMs ?? settings.transitionMs
    yield* director.update(flow(
      set(src === null ? null : { src }),
      Scene.transition(options?.transition ?? "dissolve", durationMs)
    ))
    yield* director.present(durationMs)
  })

/** Changes the background (`null` clears it). */
export const bg: (src: string | null, options?: PictureOptions) => Effect.Effect<void, never, Director> = picture(
  Scene.background
)

/** Shows a full-screen CG over the stage (`null` hides it). */
export const cg: (src: string | null, options?: PictureOptions) => Effect.Effect<void, never, Director> = picture(
  Scene.cg
)

/** Plays (or with `null`, stops) background music; it is part of the scene, so it survives save / load. */
export const bgm = (src: string | null, options?: { readonly volume?: number }): Effect.Effect<void, never, Director> =>
  Director.use((director) =>
    director.update(Scene.music(src === null ? null : { src, volume: options?.volume ?? 1 }))
  )

export const sfx = (src: string): Effect.Effect<void, never, Director> =>
  Director.use((director) => director.emit({ _tag: "Sound", channel: "sfx", src }))

export const voice = (src: string): Effect.Effect<void, never, Director> =>
  Director.use((director) => director.emit({ _tag: "Sound", channel: "voice", src }))

/** Pauses; skippable by a click, instant while skipping or replaying. */
export const wait = (duration: Duration.Input): Effect.Effect<void, never, Director> =>
  Director.use((director) => director.present(Duration.toMillis(duration)))

/** Plays a full-screen transition. */
export const transition = (kind: Scene.TransitionKind, durationMs: number): Effect.Effect<void, never, Director> =>
  Director.use((director) =>
    director.update(Scene.transition(kind, durationMs)).pipe(Effect.andThen(director.present(durationMs)))
  )

/** Empties the textbox. */
export const clear = (): Effect.Effect<void, never, Director> =>
  Director.use((director) => director.update(Scene.clearText))

/** Where to go next, as a label's return value: `return goto("#ending")`. */
export const goto = (target: string): Next => ({ _tag: "Goto", target })

/** Ends the current call frame (the whole game at top level). */
export const end = (): Next => ({ _tag: "End" })

/** Runs another label chain like a subroutine and comes back. */
export const call = (target: string): Effect.Effect<void, StoryError, Director> =>
  Director.use((director) => director.call(target))

/**
 * Leaves the current label for `target` from anywhere, e.g. inline code that
 * cannot `return`. Story code is otherwise expected to `return goto(...)`.
 */
export const jump = (target: string): Effect.Effect<never, Jump> => Effect.fail(new Jump({ next: goto(target) }))
