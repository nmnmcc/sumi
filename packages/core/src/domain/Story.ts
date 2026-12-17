/**
 * Stories as the compiler emits them, and their control flow: targets, what a
 * label returns (`Next`), and how running a story fails.
 *
 * A target is `"file.md#anchor"`, `"file.md"` (the start of the file) or, from
 * story code, `"#anchor"` (same file).
 */
import { Option, Schema, type Effect, type Types } from "effect"

// -- control flow ---------------------------------------------------------------

/** What a label returns: where the story goes next (`void` means fall through). */
export const Next = Schema.TaggedUnion({
  Goto: { target: Schema.String },
  End: {}
})
export type Next = typeof Next.Type

/**
 * Non-local exit out of the running label, raised by `jump()` in inline story
 * code (which cannot `return`). The engine turns it back into a `Next`.
 */
export class Jump extends Schema.TaggedError<Jump>()("Jump", { next: Next }) {}

// -- compiled stories -----------------------------------------------------------

/**
 * A label's code: a generator over Effects, as emitted by the compiler. `$` is
 * the game state, mutable so that stories can write `$.love += 1`. `R` is
 * every service the code uses (the `Director` included).
 */
export type LabelBody<S, R> = ($: Types.DeepMutable<S>) => Generator<Effect.Effect<unknown, unknown, R>, Next | void, never>

export interface Label<S, R> {
  readonly anchor: string
  readonly body: LabelBody<S, R>
}

/** One compiled Markdown file; labels in document order, which is also the fall-through order. */
export interface CompiledStory<S = unknown, R = never> {
  readonly fileKey: string
  readonly meta: Readonly<Record<string, unknown>>
  readonly labels: ReadonlyArray<Label<S, R>>
}

export type Stories<S = unknown, R = never> = Readonly<Record<string, CompiledStory<S, R>>>

export declare namespace Stories {
  /** Stories of some game, e.g. as delivered by hot reload. */
  export type Any = Stories<any, any>
}

// -- targets --------------------------------------------------------------------

export const targetOf = (fileKey: string, anchor: string): string => `${fileKey}#${anchor}`

/** Splits a target into file and anchor; `"#x"` is relative to `from`, a bare file means its first label. */
export const parseTarget = (target: string, from = ""): { readonly fileKey: string; readonly anchor: Option.Option<string> } => {
  const hash = target.indexOf("#")
  if (hash < 0) return { fileKey: target, anchor: Option.none() }
  return { fileKey: hash === 0 ? from : target.slice(0, hash), anchor: Option.some(target.slice(hash + 1)) }
}

// -- errors -----------------------------------------------------------------------

/** No label answers to `target`. */
export class UnknownTarget extends Schema.TaggedError<UnknownTarget>()("UnknownTarget", { target: Schema.String }) {}

/** Story code in the label at `target` failed. */
export class LabelFailed extends Schema.TaggedError<LabelFailed>()("LabelFailed", {
  target: Schema.String,
  cause: Schema.Defect()
}) {}

/** The game state does not fit the game's State schema (decoding a checkpoint or encoding one at `target`). */
export class StateMismatch extends Schema.TaggedError<StateMismatch>()("StateMismatch", {
  target: Schema.String,
  issue: Schema.String
}) {}

export class StoryError extends Schema.TaggedError<StoryError>()("StoryError", {
  reason: Schema.Union([UnknownTarget, LabelFailed, StateMismatch])
}) {}

/** A sentence for the player / author, and the target it happened at. */
export const describe = ({ reason }: StoryError): { readonly message: string; readonly target: string } => {
  switch (reason._tag) {
    case "UnknownTarget":
      return { message: `No label answers to "${reason.target}".`, target: reason.target }
    case "LabelFailed":
      return { message: `Story code failed: ${String(reason.cause)}`, target: reason.target }
    case "StateMismatch":
      return { message: `The game state does not fit its schema: ${reason.issue}`, target: reason.target }
  }
}
