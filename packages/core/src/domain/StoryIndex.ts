/** Resolves targets to labels across all stories, and knows the fall-through order. */
import { Array as Arr, Option } from "effect"
import { type Label, parseTarget, type Stories, targetOf } from "./Story.ts"

export interface ResolvedLabel<S, R> extends Label<S, R> {
  readonly fileKey: string
  /** Canonical target, `"file.md#anchor"`. */
  readonly target: string
  readonly index: number
}

export interface StoryIndex<S, R> {
  readonly resolve: (target: string, from?: string) => Option.Option<ResolvedLabel<S, R>>
  /** The label control falls through to after `label`. */
  readonly after: (label: ResolvedLabel<S, R>) => Option.Option<ResolvedLabel<S, R>>
  readonly labels: ReadonlyArray<ResolvedLabel<S, R>>
}

export const make = <S, R>(stories: Stories<S, R>): StoryIndex<S, R> => {
  const files = new Map(
    Object.values(stories).map((story) =>
      [
        story.fileKey,
        story.labels.map((label, index): ResolvedLabel<S, R> => ({
          ...label,
          fileKey: story.fileKey,
          target: targetOf(story.fileKey, label.anchor),
          index
        }))
      ] as const
    )
  )
  return {
    resolve: (target, from) => {
      const { fileKey, anchor } = parseTarget(target, from)
      return Option.flatMap(
        Option.fromUndefinedOr(files.get(fileKey)),
        (labels) =>
          Option.match(anchor, {
            onNone: () => Arr.head(labels),
            onSome: (a) => Arr.findFirst(labels, (label) => label.anchor === a)
          })
      )
    },
    after: (label) => Arr.get(files.get(label.fileKey) ?? [], label.index + 1),
    labels: [...files.values()].flat()
  }
}
