/** What the compiler takes and produces; crosses the content mapper's RPC boundary. */
import { Schema } from "effect"
import { CompilerOptions } from "./CompilerOptions.ts"
import { Diagnostic } from "./Diagnostic.ts"
import { StoryManifest } from "./StoryManifest.ts"

export const CompileInput = Schema.Struct({
  /** Absolute file name of the Markdown story. */
  fileName: Schema.String,
  source: Schema.String,
  options: CompilerOptions
})
export type CompileInput = typeof CompileInput.Type

/** How a virtual span relates to the source (TypeScript content mapper protocol). */
export const SpanMapKind = { Verbatim: 0, Atom: 1, Alias: 2 } as const
export type SpanMapKind = typeof SpanMapKind[keyof typeof SpanMapKind]

/**
 * Language-service features of a span: a bitmask, the bits of typescript-go's
 * `spanmap.Feature` that the compiler uses. Diagnostics always map.
 */
export const SpanMapFeature = {
  None: 0,
  Hover: 1,
  Completion: 4,
  Definition: 8,
  References: 64,
  DocumentHighlights: 128,
  All: 1048575
} as const

/**
 * `[virtualStart, virtualLength, originalStart, originalLength, kind, features?]`,
 * UTF-16 offsets, ordered and disjoint in both texts. No `features` means all.
 */
export const SpanMapSegment = Schema.Tuple([
  Schema.Int,
  Schema.Int,
  Schema.Int,
  Schema.Int,
  Schema.Literals([SpanMapKind.Verbatim, SpanMapKind.Atom, SpanMapKind.Alias]),
  Schema.optionalKey(Schema.Int)
])
export type SpanMapSegment = typeof SpanMapSegment.Type

/**
 * The source offset a generated offset comes from: the same character in a
 * verbatim span, the start of an atom or alias; between spans, the end of the
 * closest span before it (0 before the first). For reporting problems found in
 * the generated code, such as syntax errors in a story's TypeScript.
 */
export const sourceOffset = (mappings: ReadonlyArray<SpanMapSegment>, offset: number): number => {
  let before = 0
  for (const [virtualStart, virtualLength, originalStart, originalLength, kind] of mappings) {
    if (virtualStart > offset) break
    if (offset < virtualStart + virtualLength) {
      return kind === SpanMapKind.Verbatim ? originalStart + Math.min(offset - virtualStart, originalLength) : originalStart
    }
    before = originalStart + originalLength
  }
  return before
}

/** A version 3 source map. */
export const SourceMap = Schema.Struct({
  version: Schema.Literal(3),
  file: Schema.optionalKey(Schema.NullOr(Schema.String)),
  names: Schema.Array(Schema.String),
  sourceRoot: Schema.optionalKey(Schema.String),
  sources: Schema.Array(Schema.NullOr(Schema.String)),
  sourcesContent: Schema.optionalKey(Schema.Array(Schema.NullOr(Schema.String))),
  mappings: Schema.String,
  ignoreList: Schema.optionalKey(Schema.Array(Schema.Int))
})
export type SourceMap = typeof SourceMap.Type

export const CompileResult = Schema.Struct({
  /** The story as a TypeScript module. */
  code: Schema.String,
  mappings: Schema.Array(SpanMapSegment),
  diagnostics: Schema.Array(Diagnostic),
  manifest: StoryManifest,
  sourceMap: SourceMap
})
export type CompileResult = typeof CompileResult.Type
