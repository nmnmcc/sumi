/**
 * Story IR → the TypeScript module the runtime runs (SPEC.md 3.1).
 *
 * One statement per Markdown block, in document order. Author code,
 * speakers, expressions, anchors and targets are mapped back to the source
 * (`Doc`), so TypeScript reports errors and serves the editor on the Markdown.
 * A menu carries each item's content as a generator next to its text: the
 * item is one unit, with no indices to keep in sync.
 *
 * Links are imports: the module exports its story as `story`, each heading
 * as `"#anchor"` and itself (its first label) as `"#"`, and a link imports
 * what it points to from the story it names. TypeScript then checks every
 * link, across files, and goes to the heading from it.
 */
import * as Path from "node:path"
import { PRELUDE_NAMES } from "@sumi/core/names"
import { type Code, codeOf, type Item, type Label, Stmt, type Story, type Target, targets, type Text } from "../domain/Story.ts"
import { SpanMapFeature } from "../domain/CompileResult.ts"
import * as Doc from "./Doc.ts"

export interface ModuleOptions {
  /** Specifier of the game module, relative to the story. */
  readonly gameImport: string
  readonly runtimeModule: string
}

const free = (name: string) => new RegExp(`(?<![\\p{ID_Continue}$.])${name.replace("$", "\\$")}(?![\\p{ID_Continue}$])`, "u")

const mentions = (codes: ReadonlyArray<Code>, name: string): boolean => {
  const pattern = free(name)
  return codes.some(({ code }) => pattern.test(code))
}

const text = ({ id, template, args }: Text): Doc.Part =>
  args.length === 0
    ? ["Sumi.t(", Doc.string(id), ", ", Doc.string(template), ")"]
    : ["Sumi.t(", Doc.string(id), ", ", Doc.string(template), ", [", args.map((arg, i) => [i === 0 ? "" : ", ", Doc.code(arg)]), "])"]

const navigation = SpanMapFeature.Hover | SpanMapFeature.Definition | SpanMapFeature.References | SpanMapFeature.DocumentHighlights

/** The binding a link is imported as; one import per link, so that each link reports its own errors. */
const local = (target: Target): string => `$link${target.span.start}`

/** `import { "#anchor" as $link12 } from "./b.md"`, the path and the anchor mapped to the link. */
const importOf = (fileKey: string) => (target: Target): Doc.Doc => {
  const name = target.anchor === null ? Doc.string("#") : Doc.stringAt(target.anchor.name, target.anchor.span, { features: navigation })
  const from = target.path === null
    ? Doc.string(`./${Path.posix.basename(fileKey)}`)
    : Doc.stringAt(target.path.name, target.path.span, {
      features: navigation | SpanMapFeature.Completion,
      prefix: /^\.\.?\//.test(target.path.name) ? "" : "./"
    })
  return Doc.lineAt(target.span.start, "import { ", name, " as ", local(target), " } from ", from)
}

const jump = (target: Target): Doc.Part =>
  target.kind === "call" ? ["yield* Sumi.call(", local(target), ")"] : ["return Sumi.goto(", local(target), ")"]

const item = ({ text: label, condition, body, then }: Item): ReadonlyArray<Doc.Doc> => {
  const options = condition === null ? "{}" : ["{ enabled: ", Doc.code(condition), " }"]
  const head: Doc.Part = ["Sumi.choice(", text(label), ", ", options]
  if (body.length === 0 && then === null) return [Doc.lineAt(label.span.start, head, "),")]
  return [
    Doc.lineAt(label.span.start, head, ", function*() {"),
    Doc.indent([...body.flatMap(stmt), ...(then === null ? [] : [Doc.lineAt(then.span.start, jump(then))])]),
    Doc.line("}),")
  ]
}

const stmt: (stmt: Stmt) => ReadonlyArray<Doc.Doc> = Stmt.match({
  Line: ({ variant, speaker, expr, text: line }) => {
    const at = speaker?.span.start ?? line.span.start
    if (variant !== "say" || speaker === null) {
      const options = variant === "quote" ? ", { variant: \"quote\" }" : ""
      return [Doc.lineAt(at, "yield* Sumi.narrate(", text(line), options, ")")]
    }
    if (!speaker.cast) return [Doc.lineAt(at, "yield* Sumi.say(Sumi.speaker(", Doc.string(speaker.name), "), ", text(line), ")")]
    // The name is written the same in both texts, so it maps verbatim rather
    // than as an alias: TypeScript carries semantic tokens only through
    // verbatim spans (measured in VS Code), and they colour the speaker.
    const member = ["game.cast.", Doc.code({ code: speaker.name, at: speaker.span.start })]
    // An expression is an argument of its own call, where TypeScript reports a
    // wrong one (an `{ expr }` option would be reported on its key, which has
    // no place in the Markdown).
    const who = expr === null ? member : ["yield* Sumi.express(", member, ", ", Doc.stringAt(expr.name, expr.span), ")"]
    return [Doc.lineAt(at, "yield* Sumi.say(", who, ", ", text(line), ")")]
  },
  Picture: ({ kind, url, path, span }) => {
    const src = path === null ? Doc.string(url) : ["new URL(", Doc.string(url), ", import.meta.url).href"]
    return [Doc.lineAt(span.start, "yield* Sumi.", kind, "(Sumi.asset(", src, "))")]
  },
  Run: ({ code, span }) => [Doc.lineAt(span.start, "yield* Sumi.run(", Doc.code(code), ")")],
  Block: ({ code, span }) => [Doc.lineAt(span.start, Doc.code(code))],
  Jump: (target) => [Doc.lineAt(target.span.start, jump(target))],
  Menu: ({ items, span }) => [Doc.lineAt(span.start, "yield* Sumi.menu(["), Doc.indent(items.flatMap(item)), Doc.line("])")],
  Clear: ({ span }) => [Doc.lineAt(span.start, "yield* Sumi.clear()")]
})

const label = (label: Label): ReadonlyArray<Doc.Doc> => {
  const key = label.anchor === "" ? Doc.string("") : Doc.atom(label.anchor, label.span)
  const parameter = mentions(codeOf(label.body), "$") ? "$" : ""
  return [
    Doc.lineAt(label.span.start, key, `: function*(${parameter}) {`),
    Doc.indent(label.body.flatMap(stmt)),
    Doc.line("},")
  ]
}

export const module = (story: Story, options: ModuleOptions): ReadonlyArray<Doc.Doc> => {
  const code = [...story.module, ...story.labels.flatMap((l) => codeOf(l.body))]
  // Only what is used, so that `noUnusedLocals` holds in stories too.
  const prelude = PRELUDE_NAMES.filter((name) => mentions(code, name))
  const runtime = Doc.string(options.runtimeModule)
  const headings = story.labels.flatMap((label, i) => label.anchor === "" ? [] : [{ label, binding: `$label${i}` }])
  return [
    Doc.line(`// Generated by @sumi/compiler from ${story.fileKey}; edit the Markdown instead.`),
    Doc.line("import * as Sumi from ", runtime),
    ...(prelude.length === 0 ? [] : [Doc.line(`import { ${prelude.join(", ")} } from `, runtime)]),
    Doc.line("import game from ", Doc.string(options.gameImport)),
    ...targets(story).map(importOf(story.fileKey)),
    ...(story.cast.length === 0
      ? []
      : [Doc.line("const { ", story.cast.map((name, i) => [i === 0 ? "" : ", ", Doc.alias(name.name, name.span)]), " } = game.cast")]),
    ...story.module.map((block) => Doc.line(Doc.code(block))),
    Doc.line(""),
    // Targets as their canonical strings. A heading's binding stands for the
    // heading, so going to a link's definition lands on it.
    Doc.line("const $file = ", Doc.string(story.fileKey)),
    ...headings.map(({ label, binding }) =>
      Doc.lineAt(label.span.start, "const ", Doc.alias(binding, label.span, navigation), " = ", Doc.string(`${story.fileKey}#${label.anchor}`))
    ),
    Doc.line(""),
    Doc.line("const $story = Sumi.story(game, {"),
    Doc.indent([
      Doc.line("fileKey: ", Doc.string(story.fileKey), ","),
      Doc.line("meta: ", JSON.stringify(story.meta), ","),
      Doc.line("anchors: ", JSON.stringify(story.labels.map((l) => l.anchor)), ","),
      Doc.line("labels: {"),
      Doc.indent(story.labels.flatMap(label)),
      Doc.line("}")
    ]),
    Doc.line("})"),
    Doc.line(""),
    // No default export: with one, TypeScript answers a link to a missing
    // heading with "did you mean to use a default import".
    Doc.line("export {"),
    Doc.indent([
      Doc.line("$story as story,"),
      Doc.line("$file as \"#\","),
      ...headings.map(({ label, binding }) => Doc.line(binding, " as ", Doc.string(`#${label.anchor}`), ","))
    ]),
    Doc.line("}")
  ]
}
