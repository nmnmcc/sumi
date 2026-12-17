/** Positions of text in the fixture's Markdown, to state expectations by what they point at. */
import * as Fs from "node:fs"
import * as Path from "node:path"

const fixture = Path.join(import.meta.dirname, "../fixtures/project")

/** Zero-based line and UTF-16 column of the `occurrence`-th `token` in `file`. */
export const positionOf = (file: string, token: string, occurrence = 0): { readonly line: number; readonly character: number } => {
  const lines = Fs.readFileSync(Path.join(fixture, file), "utf8").split("\n")
  let seen = 0
  for (const [line, text] of lines.entries()) {
    for (let character = text.indexOf(token); character >= 0; character = text.indexOf(token, character + 1)) {
      if (seen++ === occurrence) return { line, character }
    }
  }
  throw new Error(`${token} not in ${file}`)
}

/** The text a zero-based range covers in `file`. */
export const textOf = (file: string, range: { readonly start: { readonly line: number; readonly character: number }; readonly end: { readonly line: number; readonly character: number } }): string => {
  const lines = Fs.readFileSync(Path.join(fixture, file), "utf8").split("\n")
  return range.start.line === range.end.line
    ? (lines[range.start.line] ?? "").slice(range.start.character, range.end.character)
    : `<${range.start.line}:${range.start.character}-${range.end.line}:${range.end.character}>`
}
