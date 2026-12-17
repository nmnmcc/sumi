/** The story as the compiler understands it, between Markdown and TypeScript. */
import { Schema } from "effect"

/** Half-open UTF-16 range of the Markdown source. */
export const Span = Schema.Struct({ start: Schema.Int, end: Schema.Int })
export type Span = typeof Span.Type

/** TypeScript written by the author; `at` is where it sits verbatim in the source. */
export const Code = Schema.Struct({ code: Schema.String, at: Schema.NullOr(Schema.Int) })
export type Code = typeof Code.Type

/** Displayable text: `{n}` in `template` stands for `args[n]`. */
export const Text = Schema.Struct({
  id: Schema.String,
  /** Whether `id` comes from a `<!-- #id -->` comment rather than the text's hash. */
  explicit: Schema.Boolean,
  template: Schema.String,
  args: Schema.Array(Code),
  span: Span
})
export type Text = typeof Text.Type

export const Name = Schema.Struct({ name: Schema.String, span: Span })
export type Name = typeof Name.Type

/** `cast` names a cast member (`game.cast[name]`); otherwise the speaker is anonymous. */
export const Speaker = Schema.Struct({ ...Name.fields, cast: Schema.Boolean })
export type Speaker = typeof Speaker.Type

/**
 * A link to a label. The generated module imports it from the story that
 * declares it (SPEC.md 3), so TypeScript checks that the file and the
 * heading exist.
 */
export const Target = Schema.Struct({
  /** Canonical: `"file.md#anchor"`, or `"file.md"` for the file's first label. */
  target: Schema.String,
  kind: Schema.Literals(["goto", "call"]),
  /** The link's path, decoded: `routes/b.md`; none for `#anchor`, which is in the same file. */
  path: Schema.NullOr(Name),
  /** The link's fragment, decoded: `#anchor`; none for the file's first label. */
  anchor: Schema.NullOr(Name),
  /** The link destination in the source. */
  span: Span
})
export type Target = typeof Target.Type

export interface Item {
  readonly text: Text
  readonly condition: Code | null
  /** Nested content, run when chosen, before `then`. */
  readonly body: ReadonlyArray<Stmt>
  readonly then: Target | null
  readonly span: Span
}

export const Item: Schema.Codec<Item> = Schema.Struct({
  text: Text,
  condition: Schema.NullOr(Code),
  body: Schema.Array(Schema.suspend((): Schema.Codec<Stmt> => Stmt)),
  then: Schema.NullOr(Target),
  span: Span
})

export const Stmt = Schema.TaggedUnion({
  Line: {
    variant: Schema.Literals(["say", "narrate", "quote"]),
    speaker: Schema.NullOr(Speaker),
    expr: Schema.NullOr(Name),
    text: Text
  },
  Picture: { kind: Schema.Literals(["bg", "cg"]), url: Schema.String, path: Schema.NullOr(Schema.String), span: Span },
  Run: { code: Code, span: Span },
  Block: { code: Code, span: Span },
  Jump: Target.fields,
  Menu: { items: Schema.Array(Item), span: Span },
  Clear: { span: Span }
})
export type Stmt = typeof Stmt.Type

export const Label = Schema.Struct({
  name: Schema.String,
  anchor: Schema.String,
  /** The heading text; empty for the preamble. */
  span: Span,
  body: Schema.Array(Stmt)
})
export type Label = typeof Label.Type

export const Story = Schema.Struct({
  fileKey: Schema.String,
  title: Schema.NullOr(Schema.String),
  meta: Schema.Record(Schema.String, Schema.Unknown),
  /** Cast members that frontmatter `cast` brings into code scope. */
  cast: Schema.Array(Name),
  /** ```ts blocks of the preamble: module scope. */
  module: Schema.Array(Code),
  /** The preamble (anchor `""`) when it has content, then one per heading. */
  labels: Schema.Array(Label)
})
export type Story = typeof Story.Type

/** Every statement of a body, nested menu content included, in document order. */
export const statements = (body: ReadonlyArray<Stmt>): ReadonlyArray<Stmt> =>
  body.flatMap((stmt) => stmt._tag === "Menu" ? [stmt, ...stmt.items.flatMap((item) => statements(item.body))] : [stmt])

/** Every piece of author code of a body, in document order. */
export const codeOf = (body: ReadonlyArray<Stmt>): ReadonlyArray<Code> =>
  body.flatMap(Stmt.match({
    Line: ({ text }) => text.args,
    Picture: () => [],
    Run: ({ code }) => [code],
    Block: ({ code }) => [code],
    Jump: () => [],
    Menu: ({ items }) =>
      items.flatMap((item) => [...item.text.args, ...(item.condition === null ? [] : [item.condition]), ...codeOf(item.body)]),
    Clear: () => []
  }))

/** Every target of a story, menu items included, in document order. */
export const targets = (story: Story): ReadonlyArray<Target> =>
  story.labels.flatMap((label) =>
    statements(label.body).flatMap((stmt): ReadonlyArray<Target> =>
      stmt._tag === "Jump" ? [stmt] : stmt._tag === "Menu" ? stmt.items.flatMap((item) => item.then ?? []) : []
    )
  )
