/**
 * Characters. Authored in a project's `src/game.ts`; a definition rather than
 * data (it carries its expression names at the type level), so an interface.
 */
import { Predicate } from "effect"

/**
 * A character. `Expr` is the union of its expression names (the keys of
 * `sprites`), so that `show(alice, "smile")` and `**Alice**（smile）` are
 * checked by TypeScript.
 */
export interface Character<Expr extends string = string> {
  readonly name: string
  readonly color: string | null
  /** Image URL per expression; `null` marks art that is not delivered yet. */
  readonly sprites: Readonly<Record<string, string | null>>
  readonly defaultExpr: string | null
  readonly "~expr"?: Expr
}

/** A character as part of a game's cast; `id` is its key in the cast. */
export interface CastMember<Expr extends string = string> extends Character<Expr> {
  readonly id: string
}

export type ExprOf<C> = C extends Character<infer E> ? E : never

export const defineCharacter = <const Sprites extends Record<string, string | null> = {}>(spec: {
  readonly name: string
  readonly color?: string
  readonly sprites?: Sprites
  readonly defaultExpr?: NoInfer<keyof Sprites & string>
}): Character<keyof Sprites & string> => ({
  name: spec.name,
  color: spec.color ?? null,
  sprites: spec.sprites ?? {},
  defaultExpr: spec.defaultExpr ?? null
})

export const isCastMember = (u: unknown): u is CastMember => Predicate.hasProperty(u, "id")

/** The sprite image of `expr`, `null` if it has none (yet). */
export const spriteOf = (who: CastMember, expr: string | null): string | null =>
  expr === null ? null : who.sprites[expr] ?? null
