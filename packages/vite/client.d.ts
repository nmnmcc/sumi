/**
 * Types of the plugin's virtual module: add `"@sumi/vite/client"` to the
 * game's tsconfig `types`.
 */
declare module "virtual:sumi/stories" {
  import type { Stories } from "@sumi/core"
  import type { Stream } from "effect"

  /** Every story under the story root, by file key. */
  export const stories: Stories.Any
  /** In development, all stories again each time one of them is hot-updated; nothing in a build. */
  export const updates: Stream.Stream<Stories.Any>
}
