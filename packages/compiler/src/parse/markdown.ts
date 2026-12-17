/**
 * Standard Markdown, nothing added: CommonMark + GFM + YAML frontmatter, and
 * small readers over the resulting mdast nodes.
 */
import type * as Md from "mdast"
import { frontmatterFromMarkdown } from "mdast-util-frontmatter"
import { fromMarkdown } from "mdast-util-from-markdown"
import { gfmFromMarkdown } from "mdast-util-gfm"
import { frontmatter } from "micromark-extension-frontmatter"
import { gfm } from "micromark-extension-gfm"
import { Predicate } from "effect"
import type { Span } from "../domain/Story.ts"

export const parseMarkdown = (source: string): Md.Root =>
  fromMarkdown(source, {
    extensions: [gfm(), frontmatter(["yaml"])],
    mdastExtensions: [gfmFromMarkdown(), frontmatterFromMarkdown(["yaml"])]
  })

export const spanOf = (node: Md.Node): Span => {
  const start = node.position?.start.offset ?? 0
  return { start, end: node.position?.end.offset ?? start }
}

/** The span of a parent's children, e.g. a heading's text without the `##`. */
export const contentSpanOf = (node: Md.Parent): Span => {
  const first = node.children[0]
  const last = node.children[node.children.length - 1]
  return first === undefined || last === undefined ? spanOf(node) : { start: spanOf(first).start, end: spanOf(last).end }
}

/** The text of a node as it reads on screen. */
export const plain = (node: Md.Node): string =>
  node.type === "html"
    ? ""
    : "value" in node && Predicate.isString(node.value)
    ? node.value
    : "children" in node && Array.isArray(node.children)
    ? (node.children as ReadonlyArray<Md.Node>).map(plain).join("")
    : ""

export const isComment = (node: Md.Node): node is Md.Html => node.type === "html"

/** Children that carry content: not blank text, not HTML comments. */
export const significant = (nodes: ReadonlyArray<Md.PhrasingContent>): ReadonlyArray<Md.PhrasingContent> =>
  nodes.filter((node) => !(node.type === "text" && node.value.trim() === "") && !isComment(node))

const typescript = new Set(["ts", "typescript", "tsx", "mts"])

export const isTypeScript = (node: Md.Code): boolean => node.lang !== null && node.lang !== undefined && typescript.has(node.lang)

/** Maps UTF-16 offsets of `text` to zero-based lines and columns. */
export const lineIndex = (text: string) => {
  const starts = [0]
  for (let i = text.indexOf("\n"); i >= 0; i = text.indexOf("\n", i + 1)) starts.push(i + 1)
  return (offset: number): { readonly line: number; readonly column: number } => {
    let low = 0
    let high = starts.length - 1
    while (low < high) {
      const mid = (low + high + 1) >> 1
      if (starts[mid]! <= offset) low = mid
      else high = mid - 1
    }
    return { line: low, column: offset - starts[low]! }
  }
}
