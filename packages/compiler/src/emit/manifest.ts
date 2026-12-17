/** Story IR → its static manifest. */
import { Stmt, type Story } from "../domain/Story.ts"
import type { StoryManifest } from "../domain/StoryManifest.ts"
import { lineIndex } from "../parse/markdown.ts"

type Entry<K extends keyof StoryManifest> = StoryManifest[K] extends ReadonlyArray<infer A> ? A : never

export const manifest = (story: Story, source: string): StoryManifest => {
  const lineOf = (offset: number) => lineIndex(source)(offset).line
  const located = (start: number) => ({ start, line: lineOf(start) })
  const target = (anchor: string) => `${story.fileKey}#${anchor}`

  const lines: Array<Entry<"lines">> = []
  const jumps: Array<Entry<"jumps">> = []
  const assets: Array<Entry<"assets">> = []

  const visit = (from: string) => (stmt: Stmt): void =>
    Stmt.match(stmt, {
      Line: ({ variant, speaker, expr, text }) => {
        lines.push({
          id: text.id,
          label: from,
          kind: variant,
          speaker: speaker === null ? null : { name: speaker.name, cast: speaker.cast },
          expr: expr?.name ?? null,
          text: text.template,
          ...located(text.span.start)
        })
      },
      Picture: ({ kind, url, path, span }) => {
        assets.push({ kind, url, path, length: span.end - span.start, ...located(span.start) })
      },
      Run: () => {},
      Block: () => {},
      Jump: ({ target, kind, span }) => {
        jumps.push({ from, target, kind, length: span.end - span.start, ...located(span.start) })
      },
      Menu: ({ items }) =>
        items.forEach((item) => {
          lines.push({
            id: item.text.id,
            label: from,
            kind: "choice",
            speaker: null,
            expr: null,
            text: item.text.template,
            ...located(item.text.span.start)
          })
          item.body.forEach(visit(from))
          if (item.then !== null) {
            const { target, kind, span } = item.then
            jumps.push({ from, target, kind, length: span.end - span.start, ...located(span.start) })
          }
        }),
      Clear: () => {}
    })

  story.labels.forEach((label) => label.body.forEach(visit(target(label.anchor))))

  return {
    fileKey: story.fileKey,
    title: story.title,
    meta: story.meta,
    labels: story.labels.map((label) => ({
      name: label.name,
      anchor: label.anchor,
      target: target(label.anchor),
      ...located(label.span.start)
    })),
    lines,
    jumps,
    assets
  }
}
