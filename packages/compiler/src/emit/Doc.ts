/**
 * Generated code as data: lines of parts, some of them mapped back to the
 * Markdown source. `render` lays the lines out and derives, in one pass, the
 * code, the TypeScript span map and a source map, so the three cannot
 * disagree.
 */
import { addMapping, GenMapping, setSourceContent, toEncodedMap } from "@jridgewell/gen-mapping"
import type { Code, Span } from "../domain/Story.ts"
import { SpanMapFeature, SpanMapKind, type SourceMap, type SpanMapSegment } from "../domain/CompileResult.ts"
import { lineIndex } from "../parse/markdown.ts"

/** Generated text that stands for `span` of the source. */
export interface Mapped {
  readonly _tag: "Mapped"
  readonly text: string
  readonly span: Span
  readonly kind: SpanMapKind
  readonly features: number
}

export type Part = string | Mapped | ReadonlyArray<Part>

export interface Line {
  readonly _tag: "Line"
  readonly parts: Part
  /**
   * Source offset of the statement. The source map points the line there, and
   * the code before its first mapped part maps to the empty span there, so an
   * error on the whole statement (unreachable code) starts at its block.
   */
  readonly at: number | null
}

export interface Indent {
  readonly _tag: "Indent"
  readonly docs: ReadonlyArray<Doc>
}

export type Doc = Line | Indent

export const line = (...parts: ReadonlyArray<Part>): Line => ({ _tag: "Line", parts, at: null })

export const lineAt = (at: number, ...parts: ReadonlyArray<Part>): Line => ({ _tag: "Line", parts, at })

export const indent = (docs: ReadonlyArray<Doc>): Indent => ({ _tag: "Indent", docs })

const mapped = (text: string, span: Span, kind: SpanMapKind, features: number): Mapped => ({
  _tag: "Mapped",
  text,
  span,
  kind,
  features
})

/** Author code, mapped one to one when it sits verbatim in the source. */
export const code = (code: Code): Part =>
  code.at === null ? code.code : mapped(code.code, { start: code.at, end: code.at + code.code.length }, SpanMapKind.Verbatim, SpanMapFeature.All)

/** An identifier that names the same thing as `span` (hover, definition, rename). */
export const alias = (name: string, span: Span, features: number = SpanMapFeature.All): Part =>
  mapped(name, span, SpanMapKind.Alias, features)

export const string = (value: string): string => JSON.stringify(value)

/**
 * A string literal for `prefix + value`, where `value` stands for `span`. When
 * the literal needs no escapes `value` maps one to one (completions inside it
 * work) and each quote maps to the empty span at its edge of `span`, so an
 * error on the whole literal points at exactly `span`. Otherwise the literal
 * maps as an atom.
 */
export const stringAt = (value: string, span: Span, options: { readonly features?: number; readonly prefix?: string } = {}): Part => {
  const { features = SpanMapFeature.All, prefix = "" } = options
  const literal = string(prefix + value)
  return literal === `"${prefix}${value}"`
    ? [
      mapped("\"", { start: span.start, end: span.start }, SpanMapKind.Atom, SpanMapFeature.None),
      prefix,
      mapped(value, span, SpanMapKind.Verbatim, features),
      mapped("\"", { start: span.end, end: span.end }, SpanMapKind.Atom, SpanMapFeature.None)
    ]
    : mapped(literal, span, SpanMapKind.Atom, features)
}

/** A literal that stands for `span` as a whole; diagnostics on it point there. */
export const atom = (value: string, span: Span): Part => mapped(string(value), span, SpanMapKind.Atom, SpanMapFeature.None)

export interface Rendered {
  readonly code: string
  readonly mappings: ReadonlyArray<SpanMapSegment>
  readonly sourceMap: SourceMap
}

/**
 * Lays out `docs` with two-space indentation. Every mapped part becomes a span
 * map segment, in virtual order; segments may cross in the source (TypeScript
 * 7.1 maps both ways regardless, see the content mapper's tests). A verbatim
 * part whose source text differs (a percent-encoded path, say) maps as an
 * atom.
 */
export const render = (docs: ReadonlyArray<Doc>, options: {
  readonly source: string
  /** The source file name as the source map refers to it. */
  readonly sourceName: string
}): Rendered => {
  const { source, sourceName } = options
  const position = lineIndex(source)
  const sourceMap = new GenMapping()
  setSourceContent(sourceMap, sourceName, source)
  const chunks: Array<string> = []
  const mappings: Array<SpanMapSegment> = []
  let length = 0
  let line = 0
  let column = 0

  const write = (text: string) => {
    chunks.push(text)
    length += text.length
    const lastBreak = text.lastIndexOf("\n")
    if (lastBreak < 0) {
      column += text.length
    } else {
      line += text.split("\n").length - 1
      column = text.length - lastBreak - 1
    }
  }

  const mapSource = (offset: number) => {
    const original = position(offset)
    addMapping(sourceMap, {
      generated: { line: line + 1, column },
      source: sourceName,
      original: { line: original.line + 1, column: original.column }
    })
  }

  /** Where the current statement's unmapped head began, until a mapped part ends it. */
  let head: { readonly start: number; readonly at: number } | null = null
  const endHead = () => {
    if (head !== null && length > head.start) {
      mappings.push([head.start, length - head.start, head.at, 0, SpanMapKind.Atom, SpanMapFeature.None])
    }
    head = null
  }

  const writeMapped = (part: Mapped) => {
    endHead()
    const start = length
    mapSource(part.span.start)
    write(part.text)
    const kind = part.kind === SpanMapKind.Verbatim && source.slice(part.span.start, part.span.end) !== part.text
      ? SpanMapKind.Atom
      : part.kind
    mappings.push(
      part.features === SpanMapFeature.All
        ? [start, part.text.length, part.span.start, part.span.end - part.span.start, kind]
        : [start, part.text.length, part.span.start, part.span.end - part.span.start, kind, part.features]
    )
  }

  const writePart = (part: Part): void => {
    if (typeof part === "string") write(part)
    else if ("_tag" in part) writeMapped(part)
    else part.forEach(writePart)
  }

  const writeDoc = (doc: Doc, depth: number): void => {
    if (doc._tag === "Indent") {
      doc.docs.forEach((child) => writeDoc(child, depth + 1))
      return
    }
    write("  ".repeat(depth))
    if (doc.at !== null) {
      mapSource(doc.at)
      head = { start: length, at: doc.at }
    }
    writePart(doc.parts)
    endHead()
    write("\n")
  }

  docs.forEach((doc) => writeDoc(doc, 0))
  const encoded = toEncodedMap(sourceMap)
  return {
    code: chunks.join(""),
    mappings,
    sourceMap: {
      version: 3,
      names: encoded.names,
      sources: encoded.sources,
      sourcesContent: encoded.sourcesContent ?? [],
      mappings: encoded.mappings
    }
  }
}
