/**
 * Markdown → story IR: frontmatter, title, labels. Pure; never fails:
 * problems become diagnostics and the rest is read as well as possible.
 */
import GithubSlugger from "github-slugger"
import type * as Md from "mdast"
import { Array as Arr, Predicate } from "effect"
import { PRELUDE_NAMES } from "@sumi/core/names"
import * as YAML from "yaml"
import type { Code, Label, Name, Stmt, Story } from "../domain/Story.ts"
import { Codes, type Diagnostic } from "../domain/Diagnostic.ts"
import { block } from "./blocks.ts"
import { identifier } from "./inline.ts"
import { contentSpanOf, isTypeScript, parseMarkdown, plain, spanOf } from "./markdown.ts"
import * as Source from "./Source.ts"

/** Names a frontmatter `cast` entry cannot take: they are bound in every story module. */
const reserved = new Set<string>([
  ...PRELUDE_NAMES,
  "Sumi",
  "game",
  "$",
  ..."await break case catch class const continue debugger default delete do else enum export extends false finally for function if implements import in instanceof interface let new null package private protected public return static super switch this throw true try typeof var void while with yield"
    .split(" ")
])

const frontmatter = (source: Source.Source, node: Md.Yaml): Readonly<Record<string, unknown>> => {
  const document = YAML.parseDocument(node.value)
  const value: unknown = document.errors.length === 0 ? document.toJS() : null
  if (Predicate.isObject(value) && !Array.isArray(value)) return { ...value }
  if (value !== null || document.errors.length > 0) {
    source.report(Codes.InvalidFrontmatter, "error", document.errors[0]?.message ?? "Frontmatter must be a YAML mapping.", spanOf(node))
  }
  return {}
}

const castOf = (source: Source.Source, meta: Readonly<Record<string, unknown>>, node: Md.Yaml): ReadonlyArray<Name> => {
  const yaml = spanOf(node)
  let from = yaml.start
  return (Array.isArray(meta.cast) ? meta.cast : []).flatMap((entry): ReadonlyArray<Name> => {
    const name = String(entry)
    const at = source.text.indexOf(name, from)
    const span = at >= 0 && at < yaml.end ? { start: at, end: at + name.length } : yaml
    from = span.end
    if (!identifier.test(name) || reserved.has(name)) {
      source.report(Codes.InvalidCastName, "error", `"${name}" cannot be brought into scope: it is not a free identifier.`, span)
      return []
    }
    return [{ name, span }]
  })
}

interface Draft {
  readonly name: string
  readonly anchor: string
  readonly span: Label["span"]
  readonly body: Array<Stmt>
}

export interface Parsed {
  readonly story: Story
  readonly diagnostics: ReadonlyArray<Diagnostic>
}

/** Every heading in the document, nested ones included, in document order. */
const headings = (node: Md.Nodes): ReadonlyArray<Md.Heading> =>
  node.type === "heading" ? [node] : "children" in node ? node.children.flatMap(headings) : []

/**
 * The anchor of every heading, as GitHub and VS Code give them: each heading
 * of the document takes its slug in turn, the title and headings that are not
 * labels included, so a label named like the title gets `-1`.
 */
const anchorsOf = (root: Md.Root): ReadonlyMap<Md.Heading, string> => {
  const slugger = new GithubSlugger()
  return new Map(headings(root).map((heading) => [heading, slugger.slug(plain(heading).trim())]))
}

export const parse = (text: string, fileKey: string): Parsed => {
  const [source, diagnostics] = Source.make(text, fileKey)
  const root = parseMarkdown(text)
  const yaml = root.children.find((node): node is Md.Yaml => node.type === "yaml")
  const meta = yaml === undefined ? {} : frontmatter(source, yaml)
  const anchors = anchorsOf(root)
  const module: Array<Code> = []
  const labels: Array<Draft> = [{ name: "", anchor: "", span: { start: 0, end: 0 }, body: [] }]
  let title: string | null = null

  for (const node of root.children) {
    const current = labels[labels.length - 1]!
    if (node.type === "heading" && node.depth === 1) {
      if (title === null) title = plain(node).trim()
      else source.report(Codes.ExtraTitle, "warning", "Only the first level-1 heading is the title; this one is ignored.", spanOf(node))
    } else if (node.type === "heading") {
      const name = plain(node).trim()
      labels.push({ name, anchor: anchors.get(node)!, span: contentSpanOf(node), body: [] })
    } else if (node.type === "code" && labels.length === 1 && isTypeScript(node)) {
      module.push(Source.code(source, node.value, spanOf(node)))
    } else {
      current.body.push(...block(source, node, false))
    }
  }

  const story: Story = {
    fileKey,
    title,
    meta,
    cast: yaml === undefined ? [] : castOf(source, meta, yaml),
    module,
    labels: Arr.filter(labels, (label) => label.anchor !== "" || label.body.length > 0)
  }
  return { story, diagnostics }
}
