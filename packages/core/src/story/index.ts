/**
 * `@sumi/core/story`: what compiled stories import (as `Sumi.*`, plus the
 * prelude names unqualified). See SPEC.md section 3.1 for the generated shape.
 */
import { Array as Arr, Effect, Option, Random, Record, Schema } from "effect"
import { type CastMember, type Character, isCastMember, spriteOf } from "../domain/Character.ts"
import type { Game } from "../domain/Game.ts"
import * as Scene from "../domain/Scene.ts"
import { type CompiledStory, Jump, type LabelBody, Next } from "../domain/Story.ts"
import * as Text from "../domain/Text.ts"
import { Director, type MenuItem } from "./Director.ts"

export * from "./prelude.ts"
export type { CompiledStory, LabelBody } from "../domain/Story.ts"
export type { Text } from "../domain/Text.ts"
export { Director } from "./Director.ts"

/**
 * Declares a story module. `game` drives typing only: it gives `$` the game's
 * State type and limits story code to the `Director` and the game's services.
 * `anchors` fixes label order (object keys that look like integers would
 * otherwise be reordered by JavaScript).
 */
export const story = <S, C extends Record<string, Character>, R>(
  _game: Game<S, C, R>,
  definition: {
    readonly fileKey: string
    readonly meta?: Readonly<Record<string, unknown>>
    readonly anchors?: ReadonlyArray<string>
    readonly labels: Readonly<Record<string, LabelBody<S, Director | R>>>
  }
): CompiledStory<S, Director | R> => ({
  fileKey: definition.fileKey,
  meta: definition.meta ?? {},
  labels: Arr.flatMap(
    definition.anchors ?? Object.keys(definition.labels),
    (anchor) => Option.toArray(Option.map(Record.get(definition.labels, anchor), (body) => ({ anchor, body })))
  )
})

/** The game's characters, for destructuring into a story's scope. */
export const cast = <G extends Game.Any>(game: G): G["cast"] => game.cast

/** A line of text with its stable id; `{n}` in the template is replaced by `args[n]`. */
export const t: (id: string, template: string, args?: ReadonlyArray<unknown>) => Text.Text = Text.make

/** A speaker that is not in the cast, e.g. `**???**`; the name is translatable text. */
export const speaker = (name: string): Scene.Speaker => ({ name: Text.speakerName(name), color: null })

/** Identity marker for asset URLs, so tooling can find them in generated code. */
export const asset = (url: string): string => url

/**
 * Changes a character's expression if it is on stage, and gives the character
 * back: `say(yield* express(who, "难过"), text)` is a line said with a new
 * expression, which keeps a wrong expression an error on its own argument.
 */
export const express = <Expr extends string>(who: CastMember<Expr>, expr: NoInfer<Expr>): Effect.Effect<CastMember<Expr>, never, Director> =>
  Director.use((director) => director.update(Scene.express(who.id, expr, spriteOf(who, expr)))).pipe(Effect.as(who))

/** A line of dialogue; `expr` changes the speaker's expression first. */
export const say: <Expr extends string>(
  who: CastMember<Expr> | Scene.Speaker,
  text: Text.Text,
  options?: { readonly expr?: NoInfer<Expr> }
) => Effect.Effect<void, never, Director> = Effect.fnUntraced(
  function*(who: CastMember | Scene.Speaker, text: Text.Text, options?: { readonly expr?: string }) {
    if (options?.expr !== undefined && isCastMember(who)) yield* express(who, options.expr)
    const speaker = isCastMember(who) ? { name: Text.castName(who.id, who.name), color: who.color } : who
    yield* Director.use((director) => director.line({ text, speaker, variant: "say" }))
  }
)

export const narrate = (
  text: Text.Text,
  options?: { readonly variant?: "narrate" | "quote" }
): Effect.Effect<void, never, Director> =>
  Director.use((director) => director.line({ text, speaker: null, variant: options?.variant ?? "narrate" }))

/** What runs when a choice is taken: like a label body, it may `return goto(...)`. */
export type ChoiceBody<E, R> = () => Generator<Effect.Effect<unknown, E, R>, Next | void, never>

export interface Choice<E = never, R = never> extends MenuItem {
  readonly body: Option.Option<ChoiceBody<E, R>>
}

export declare namespace Choice {
  export type Error<C> = C extends Choice<infer E, infer _R> ? E : never
  export type Services<C> = C extends Choice<infer _E, infer R> ? R : never
}

export const choice = <E = never, R = never>(
  text: Text.Text,
  options?: { readonly enabled?: boolean },
  body?: ChoiceBody<E, R>
): Choice<E, R> => ({ text, enabled: options?.enabled ?? true, body: Option.fromUndefinedOr(body) })

/**
 * Shows a menu, runs the body of the chosen item (if it has one) and resolves
 * with its index. A body that returns `goto(...)` / `end()` leaves the label.
 */
export const menu: <const Choices extends ReadonlyArray<Choice<any, any>>>(
  choices: Choices
) => Effect.Effect<number, Jump | Choice.Error<Choices[number]>, Director | Choice.Services<Choices[number]>> = Effect
  .fnUntraced(function*(choices: ReadonlyArray<Choice<any, any>>) {
    const index = yield* Director.use((director) => director.menu(choices))
    const body = Option.flatMap(Arr.get(choices, index), (chosen) => chosen.body)
    if (Option.isSome(body)) {
      const next = yield* Effect.gen(body.value)
      if (next !== undefined) return yield* new Jump({ next })
    }
    return index
  })

/** A random integer in `[min, max]`, reproducible across save / load and rollback. */
export const random = (min: number, max: number): Effect.Effect<number> => Random.nextIntBetween(min, max)

const isNext = Schema.is(Next)

/**
 * Evaluates an inline-code statement: an Effect runs, a `goto()` / `end()`
 * value jumps, anything else (e.g. `$.score += 1`) is just its value.
 */
export function run<A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, E, R>
export function run(next: Next): Effect.Effect<never, Jump>
export function run<A>(value: A): Effect.Effect<A>
export function run(value: unknown): Effect.Effect<unknown, unknown, unknown> {
  if (Effect.isEffect(value)) return value
  if (isNext(value)) return Effect.fail(new Jump({ next: value }))
  return Effect.succeed(value)
}
