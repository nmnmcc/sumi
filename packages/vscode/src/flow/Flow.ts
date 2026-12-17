/**
 * A project's story flow (SPEC.md 11): its stories in reading order from one
 * of them, their labels, and the jumps between them, from the stories'
 * manifests. Pure.
 */
import { readingOrder, type StoryManifest } from "@sumi/compiler"

/** A label, by its target, where its heading is in the story. */
export interface Label {
  readonly target: string
  readonly name: string
  readonly line: number
}

/** A story: its target (`fileKey`, its start) stands for the code before its first label too. */
export interface Story {
  readonly fileKey: string
  readonly title: string | null
  readonly labels: ReadonlyArray<Label>
}

export interface Jump {
  readonly from: string
  readonly to: string
  readonly kind: "goto" | "call"
}

export interface Flow {
  readonly stories: ReadonlyArray<Story>
  readonly jumps: ReadonlyArray<Jump>
}

/** A label's target, or the story's own for its preamble (`"a.md#"`). */
const node = (target: string): string => target.endsWith("#") ? target.slice(0, -1) : target

export const make = (manifests: ReadonlyArray<StoryManifest>, start: string): Flow => {
  const ordered = readingOrder(start, manifests)
  const jumps = new Map<string, Jump>()
  for (const manifest of ordered) {
    for (const { from, target, kind } of manifest.jumps) {
      const jump: Jump = { from: node(from), to: target, kind }
      jumps.set(JSON.stringify(jump), jump)
    }
  }
  return {
    stories: ordered.map(({ fileKey, labels, title }) => ({
      fileKey,
      title,
      labels: labels.filter((label) => label.anchor !== "").map(({ line, name, target }) => ({ target, name, line }))
    })),
    jumps: [...jumps.values()]
  }
}

/** Where a node of the flow is: its story and the line of its heading (0, the top, for a story's start). */
export const locate = (flow: Flow, target: string): { readonly fileKey: string; readonly line: number } | undefined => {
  for (const story of flow.stories) {
    if (story.fileKey === target) return { fileKey: story.fileKey, line: 0 }
    const label = story.labels.find((label) => label.target === target)
    if (label !== undefined) return { fileKey: story.fileKey, line: label.line }
  }
  return undefined
}
