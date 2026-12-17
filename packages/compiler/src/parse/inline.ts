/** Reading inside a paragraph: text with interpolations, link targets, speakers. */
import type * as Md from "mdast"
import { Option, Predicate } from "effect"
import { type Code, type Name, type Span, type Speaker, Stmt, type Target, type Text } from "../domain/Story.ts"
import { Codes } from "../domain/Diagnostic.ts"
import { isComment, plain, spanOf } from "./markdown.ts"
import * as Source from "./Source.ts"
import { isExternal, resolveLink } from "./targets.ts"

/** A JavaScript identifier: such a speaker is a cast member. */
export const identifier = /^[\p{ID_Start}$_][\p{ID_Continue}$‌‍]*$/u

const explicitIdComment = /^<!--\s*#([\w.-]+)\s*-->$/

/** The id given by a `<!-- #id -->` comment among `nodes`, if any. */
export const explicitId = (nodes: ReadonlyArray<Md.PhrasingContent>): string | null =>
  nodes.flatMap((node) => isComment(node) ? [explicitIdComment.exec(node.value.trim())?.[1]] : [])
    .find(Predicate.isString) ?? null

/** Literal text and interpolated code, in order; formatting is dropped. */
const pieces = (source: Source.Source, nodes: ReadonlyArray<Md.PhrasingContent>): ReadonlyArray<string | Code> =>
  nodes.flatMap((node): ReadonlyArray<string | Code> => {
    switch (node.type) {
      case "text":
        return [node.value]
      case "inlineCode":
        return [Source.code(source, node.value, spanOf(node))]
      case "break":
        return ["\n"]
      case "image":
      case "imageReference":
        return [node.alt ?? ""]
      case "html":
      case "footnoteReference":
        return []
      default:
        return "children" in node ? pieces(source, node.children) : []
    }
  })

/** Displayable text; `speaker` (a name, `""` or a marker) only feeds the line id. */
export const text = (
  source: Source.Source,
  nodes: ReadonlyArray<Md.PhrasingContent>,
  span: Span,
  speaker: string,
  explicit: string | null
): Text => {
  const parts = pieces(source, nodes)
  const args = parts.filter((part): part is Code => !Predicate.isString(part))
  const template = parts.map((part) => Predicate.isString(part) ? part : `{${args.indexOf(part)}}`).join("").trim()
  return { id: source.lineId(speaker, template, explicit), explicit: explicit !== null, template, args, span }
}

/** Where the destination of `link` is written as is in the source; none if it is not (escapes). */
const destinationOf = (source: Source.Source, link: Md.Link): Option.Option<Span> => {
  const span = spanOf(link)
  const at = source.text.lastIndexOf(link.url, span.end)
  return link.url !== "" && at > span.start ? Option.some({ start: at, end: at + link.url.length }) : Option.none()
}

/** The target of a link; reports (and drops) links that are not story targets. */
export const target = (source: Source.Source, link: Md.Link): Option.Option<Target> => {
  const destination = destinationOf(source, link)
  const span = Option.getOrElse(destination, () => spanOf(link))
  const resolved = resolveLink(link.url, source.fileKey)
  if (Option.isNone(resolved)) {
    source.report(
      Codes.InvalidTarget,
      "error",
      isExternal(link.url) ? `"${link.url}" is an external link, not a story target.` : `"${link.url}" points outside the story root.`,
      span
    )
  }
  // Where the destination is not written as is, its parts stand for all of it.
  const part = (offset: number, length: number): Span =>
    Option.match(destination, {
      onNone: () => span,
      onSome: ({ start }) => ({ start: start + offset, end: start + offset + length })
    })
  return Option.map(resolved, ({ target, path, fragment }): Target => ({
    target,
    kind: link.title === "call" ? "call" : "goto",
    path: Option.getOrNull(Option.map(path, ({ value, length }) => ({ name: value, span: part(0, length) }))),
    anchor: Option.getOrNull(Option.map(fragment, ({ value, offset, length }) => ({ name: value, span: part(offset, length) }))),
    span
  }))
}

/** `（表情）：` or `(expr):` right after the speaker. */
const dialoguePrefix = /^\s*(?:[（(]\s*([^）)]*?)\s*[）)])?\s*[：:]\s*/

/** `**Name**：text` or `**Name**（expr）：text`; none if the paragraph is not dialogue. */
export const dialogue = (source: Source.Source, paragraph: Md.Paragraph): Option.Option<Stmt> => {
  const [first, second, ...rest] = paragraph.children
  if (first?.type !== "strong" || second?.type !== "text") return Option.none()
  const prefix = dialoguePrefix.exec(second.value)
  const name = plain(first).trim()
  if (prefix === null || name === "") return Option.none()
  const nameStart = source.text.indexOf(name, spanOf(first).start)
  const speaker: Speaker = { name, span: { start: nameStart, end: nameStart + name.length }, cast: identifier.test(name) }
  const exprName = prefix[1] ?? ""
  const exprStart = spanOf(second).start + prefix[0].indexOf(exprName)
  const expr: Name | null = exprName === "" ? null : { name: exprName, span: { start: exprStart, end: exprStart + exprName.length } }
  const body = [{ ...second, value: second.value.slice(prefix[0].length) }, ...rest]
  return Option.some(Stmt.cases.Line.make({
    variant: "say",
    speaker,
    expr,
    text: text(source, body, spanOf(paragraph), name, explicitId(paragraph.children))
  }))
}
