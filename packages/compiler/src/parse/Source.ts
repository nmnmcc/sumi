/**
 * The file being parsed: its text, its key, the diagnostics reported so far
 * and its line ids. One per `parse` call; never shared.
 */
import type { Code, Span } from "../domain/Story.ts"
import type { Diagnostic } from "../domain/Diagnostic.ts"
import { allocator } from "./lineIds.ts"

export interface Source {
  readonly text: string
  readonly fileKey: string
  readonly report: (code: number, category: Diagnostic["category"], messageText: string, span: Span) => void
  /** The id of the next displayable text (see `lineIds.ts`). */
  readonly lineId: (speaker: string, template: string, explicit: string | null) => string
}

export const make = (text: string, fileKey: string): readonly [Source, ReadonlyArray<Diagnostic>] => {
  const diagnostics: Array<Diagnostic> = []
  const source: Source = {
    text,
    fileKey,
    report: (code, category, messageText, span) => {
      diagnostics.push({ code, category, messageText, start: span.start, length: Math.max(0, span.end - span.start) })
    },
    lineId: allocator(fileKey)
  }
  return [source, diagnostics]
}

/**
 * Author code found in `span`, with where it sits verbatim (`node.value` of
 * inline code and code blocks is the source text minus fences, so it is found
 * as is).
 */
export const code = (source: Source, value: string, span: Span): Code => {
  const found = source.text.indexOf(value, span.start)
  return { code: value, at: found >= 0 && found + value.length <= span.end ? found : null }
}
