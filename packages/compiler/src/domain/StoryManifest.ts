/**
 * What a story contains, statically: labels, lines, jumps and assets. Used
 * for cross-file checks, translation tables, voice scripts and coverage.
 */
import { parseTarget } from "@sumi/core"
import { Schema } from "effect"

const Located = { start: Schema.Int, line: Schema.Int }

export const StoryManifest = Schema.Struct({
  fileKey: Schema.String,
  title: Schema.NullOr(Schema.String),
  meta: Schema.Record(Schema.String, Schema.Unknown),
  labels: Schema.Array(Schema.Struct({ name: Schema.String, anchor: Schema.String, target: Schema.String, ...Located })),
  lines: Schema.Array(Schema.Struct({
    id: Schema.String,
    label: Schema.String,
    kind: Schema.Literals(["say", "narrate", "quote", "choice"]),
    /** Who says it: a cast member (`game.cast[name]`) or an anonymous speaker (`**???**`). */
    speaker: Schema.NullOr(Schema.Struct({ name: Schema.String, cast: Schema.Boolean })),
    expr: Schema.NullOr(Schema.String),
    text: Schema.String,
    ...Located
  })),
  jumps: Schema.Array(Schema.Struct({
    from: Schema.String,
    target: Schema.String,
    kind: Schema.Literals(["goto", "call"]),
    length: Schema.Int,
    ...Located
  })),
  assets: Schema.Array(Schema.Struct({
    kind: Schema.Literals(["bg", "cg"]),
    url: Schema.String,
    /** Path relative to the story root, or `null` for an absolute URL. */
    path: Schema.NullOr(Schema.String),
    /** Length of the picture's paragraph. */
    length: Schema.Int,
    ...Located
  }))
})
export type StoryManifest = typeof StoryManifest.Type

/**
 * The stories in the order a reader comes to them: the one `start` is in
 * (the game's start, for a translator; the story open in the editor, for its
 * flow), then those its links lead to, link by link, then any no link leads to.
 */
export const readingOrder = (start: string, manifests: ReadonlyArray<StoryManifest>): ReadonlyArray<StoryManifest> => {
  const byKey = new Map(manifests.map((manifest) => [manifest.fileKey, manifest]))
  const reached = new Set<string>()
  const queue = [parseTarget(start).fileKey]
  for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
    const manifest = byKey.get(next)
    if (manifest === undefined || reached.has(next)) continue
    reached.add(next)
    for (const jump of manifest.jumps) queue.push(parseTarget(jump.target, next).fileKey)
  }
  return [...[...reached].map((key) => byKey.get(key)!), ...manifests.filter((manifest) => !reached.has(manifest.fileKey))]
}
