/**
 * What a game is made of: the language it is written in, its state schema,
 * its cast and where it starts.
 * Authored in a project's `src/game.ts` and imported by every story. A
 * definition holding a Schema and a Layer, so an interface.
 */
import { Layer, Record, type Schema } from "effect"
import type { CastMember, Character, ExprOf } from "./Character.ts"
import * as Settings from "./Settings.ts"

export interface Game<S, C extends Record<string, Character> = Record<string, Character>, R = never> {
  readonly id: string
  /** The BCP 47 locale its stories, title and cast names are written in (canonical form). */
  readonly locale: string
  readonly title: string
  /** Game state (`$` in stories); must be encodable to JSON. */
  readonly state: Schema.Codec<S, unknown>
  readonly initial: S
  readonly cast: { readonly [K in keyof C]: CastMember<ExprOf<C[K]>> }
  /** Target of a new game: `"file.md"` or `"file.md#anchor"`. */
  readonly start: string
  readonly settings: Settings.Settings
  /** Services that story code may use in addition to the runtime's. */
  readonly layer: Layer.Layer<R>
}

export declare namespace Game {
  /** Any game. `R` is `never` because `layer` is contravariant in it. */
  export type Any = Game<any, any, never>
  export type State<G> = G extends Game<infer S, any, any> ? S : never
  export type Services<G> = G extends Game<any, any, infer R> ? R : never
}

interface GameSpec<S, C extends Record<string, Character>> {
  readonly id: string
  /** The language the game is written in, as a BCP 47 tag: `"en-US"`, `"ja"`, `"zh-Hant"`. No language is assumed. */
  readonly locale: string
  readonly title: string
  readonly state: Schema.Codec<S, unknown>
  readonly initial: NoInfer<S>
  readonly cast: C
  readonly start: string
  readonly settings?: Partial<Settings.Settings>
}

/**
 * Defines a game. Pass `layer` to give story code extra services (plugins);
 * the services it provides become available to every story.
 */
export function defineGame<S, const C extends Record<string, Character>>(spec: GameSpec<S, C>): Game<S, C>
export function defineGame<S, const C extends Record<string, Character>, R>(
  spec: GameSpec<S, C> & { readonly layer: Layer.Layer<R> }
): Game<S, C, R>
export function defineGame(
  spec: GameSpec<unknown, Record<string, Character>> & { readonly layer?: Layer.Layer<never> }
): Game<unknown> {
  return {
    id: spec.id,
    // Throws a RangeError for what is not a well-formed tag: a game written in
    // no particular language would get the wrong fonts, line breaking and voice.
    locale: Intl.getCanonicalLocales(spec.locale)[0]!,
    title: spec.title,
    state: spec.state,
    initial: spec.initial,
    cast: Record.map(spec.cast, (character, id) => ({ ...character, id })),
    start: spec.start,
    settings: { ...Settings.defaults, ...spec.settings },
    layer: spec.layer ?? Layer.empty
  }
}
