/**
 * Story IR → edits that write each hashed line id into the Markdown as an
 * explicit `<!-- #id -->` (SPEC.md 10, `sumi ids pin`). A hashed id follows
 * the words, so editing a line would orphan its translation and voice; a
 * pinned one stays. Pinning changes no id: the comment holds the id the line
 * has now, and comments are not part of the text.
 */
import { Stmt, type Story, type Text } from "../domain/Story.ts"
import type { TextEdit } from "../domain/TextEdit.ts"

/** The end of the line `offset` is on, before trailing blanks and the line break. */
const endOfLine = (source: string, offset: number): number => {
  const newline = source.indexOf("\n", offset)
  let end = newline < 0 ? source.length : newline
  while (end > offset && /[ \t\r]/.test(source[end - 1]!)) end--
  return end
}

const pin = (story: Story, text: Text, at: number): ReadonlyArray<TextEdit> =>
  text.explicit ? [] : [{ start: at, end: at, newText: `<!-- #${text.id.slice(story.fileKey.length + 1)} -->` }]

export const pins = (story: Story, source: string): ReadonlyArray<TextEdit> => {
  const visit = (stmt: Stmt): ReadonlyArray<TextEdit> =>
    Stmt.match(stmt, {
      // The paragraph ends where its text does (in a quote too).
      Line: ({ text }) => pin(story, text, text.span.end),
      // A choice's id belongs on its first line: what follows is the item's content.
      Menu: ({ items }) =>
        items.flatMap((item) => [...pin(story, item.text, endOfLine(source, item.text.span.end)), ...item.body.flatMap(visit)]),
      Picture: () => [],
      Run: () => [],
      Block: () => [],
      Jump: () => [],
      Clear: () => []
    })
  return story.labels.flatMap((label) => label.body.flatMap(visit))
}
