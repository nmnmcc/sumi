/** Reading block nodes into statements (SPEC.md 2.2 and 2.3). */
import type * as Md from "mdast"
import { Option } from "effect"
import { type Item, Stmt } from "../domain/Story.ts"
import { Codes } from "../domain/Diagnostic.ts"
import { dialogue, explicitId, target, text } from "./inline.ts"
import { isTypeScript, significant, spanOf } from "./markdown.ts"
import * as Source from "./Source.ts"
import { isExternal, resolvePath } from "./targets.ts"

/** Marks choice texts in line ids, so a choice and a narration with the same words differ. */
const choiceSpeaker = "\u0001choice"

const picture = (source: Source.Source, image: Md.Image, paragraph: Md.Paragraph): Stmt => {
  const span = spanOf(paragraph)
  const title = image.title ?? "bg"
  if (title !== "bg" && title !== "cg") {
    source.report(Codes.UnknownPictureKind, "warning", `Unknown picture kind "${title}": use "bg" or "cg".`, span)
  }
  const path = isExternal(image.url) ? Option.none() : resolvePath(image.url, source.fileKey)
  return Stmt.cases.Picture.make({ kind: title === "cg" ? "cg" : "bg", url: image.url, path: Option.getOrNull(path), span })
}

const paragraph = (source: Source.Source, node: Md.Paragraph, quote: boolean): ReadonlyArray<Stmt> => {
  const parts = significant(node.children)
  const only = parts.length === 1 ? parts[0] : undefined
  if (only?.type === "image") return [picture(source, only, node)]
  if (only?.type === "inlineCode") {
    return [Stmt.cases.Run.make({ code: Source.code(source, only.value, spanOf(only)), span: spanOf(node) })]
  }
  if (only?.type === "link" && !quote) return Option.toArray(Option.map(target(source, only), (t) => Stmt.cases.Jump.make(t)))
  const said = quote ? Option.none() : dialogue(source, node)
  return Option.match(said, {
    onSome: (line) => [line],
    onNone: () => [
      Stmt.cases.Line.make({
        variant: quote ? "quote" : "narrate",
        speaker: null,
        expr: null,
        text: text(source, node.children, spanOf(node), "", explicitId(node.children))
      })
    ]
  })
}

/** The leading paragraph of a menu item and its link, if the item starts with one. */
const linkOf = (item: Md.ListItem): Option.Option<readonly [Md.Paragraph, Md.Link]> => {
  const head = item.children[0]
  if (head?.type !== "paragraph") return Option.none()
  const first = significant(head.children)[0]
  return first?.type === "link" ? Option.some([head, first] as const) : Option.none()
}

/**
 * Splits an item's first paragraph after its first line: `- [Talk](#)` may
 * continue on the next line (`  **Alice**: Hi.`) without a blank line, which
 * Markdown reads as one paragraph.
 */
const splitFirstLine = (head: Md.Paragraph): readonly [ReadonlyArray<Md.PhrasingContent>, Option.Option<Md.Paragraph>] => {
  const index = head.children.findIndex((node) => node.type === "text" && node.value.includes("\n"))
  const breaking = head.children[index]
  if (breaking?.type !== "text") return [head.children, Option.none()]
  const cut = breaking.value.indexOf("\n") + 1
  const start = spanOf(breaking).start + cut
  const rest: Md.Text = {
    type: "text",
    value: breaking.value.slice(cut).replace(/^[ \t]+/, ""),
    position: { start: { line: 0, column: 0, offset: start }, end: breaking.position!.end }
  }
  const tail = [...(rest.value === "" ? [] : [rest]), ...head.children.slice(index + 1)]
  return [
    [...head.children.slice(0, index), { ...breaking, value: breaking.value.slice(0, cut - 1) }],
    tail.length === 0 ? Option.none() : Option.some({ type: "paragraph", children: tail, position: { start: rest.position!.start, end: head.position!.end } })
  ]
}

const item = (source: Source.Source, node: Md.ListItem, head: Md.Paragraph, link: Md.Link): Item => {
  const [first, continued] = splitFirstLine(head)
  const condition = significant(first).slice(1).find((n): n is Md.InlineCode => n.type === "inlineCode")
  const rest = [...Option.toArray(continued), ...node.children.slice(1)]
  return {
    text: text(source, link.children, spanOf(link), choiceSpeaker, explicitId(first)),
    condition: condition === undefined ? null : Source.code(source, condition.value, spanOf(condition)),
    body: rest.flatMap((child) => block(source, child, false)),
    then: link.url === "" || link.url === "#" ? null : Option.getOrNull(target(source, link)),
    span: spanOf(node)
  }
}

const menu = (source: Source.Source, list: Md.List): ReadonlyArray<Stmt> => {
  const linked = list.children.map(linkOf)
  if (linked.every(Option.isNone)) {
    source.report(Codes.NotAMenu, "warning", "A list whose items do not start with links is not a menu; it is ignored.", spanOf(list))
    return []
  }
  const items = list.children.flatMap((node, index) =>
    Option.match(linked[index] ?? Option.none(), {
      onNone: () => {
        source.report(Codes.ItemWithoutLink, "error", "A menu item must start with a link: [text](#target).", spanOf(node))
        return []
      },
      onSome: ([head, link]) => [item(source, node, head, link)]
    })
  )
  return [Stmt.cases.Menu.make({ items, span: spanOf(list) })]
}

export const block = (source: Source.Source, node: Md.RootContent, quote: boolean): ReadonlyArray<Stmt> => {
  switch (node.type) {
    case "paragraph":
      return paragraph(source, node, quote)
    case "blockquote":
      return node.children.flatMap((child) => block(source, child, true))
    case "list":
      return menu(source, node)
    case "code":
      return isTypeScript(node) ? [Stmt.cases.Block.make({ code: Source.code(source, node.value, spanOf(node)), span: spanOf(node) })] : []
    case "thematicBreak":
      return [Stmt.cases.Clear.make({ span: spanOf(node) })]
    case "html":
    case "definition":
    case "yaml":
      return []
    case "heading":
      source.report(Codes.Unsupported, "warning", "A heading inside a list or quote is not a label; it is ignored.", spanOf(node))
      return []
    default:
      source.report(Codes.Unsupported, "warning", `Unsupported Markdown (${node.type}) is ignored.`, spanOf(node))
      return []
  }
}
