/**
 * The virtual modules of the plugin (SPEC.md 7). `virtual:sumi/stories` is
 * what games import; `virtual:sumi/hot` exists in development only, as the
 * channel from hot-updated story modules to `updates`. It must not import the
 * stories (they import it), so it is a module of its own.
 *
 * Both import `effect` as the game's own dependency.
 */

export const storiesId = "virtual:sumi/stories"
export const hotId = "virtual:sumi/hot"

/** Appended to each story in development: it accepts its own updates and reports the new story. */
export const hotFooter = `
import { replace as $sumiReplace } from "${hotId}"
if (import.meta.hot) import.meta.hot.accept((next) => { if (next) $sumiReplace(next.story) })
`

/**
 * `stories`: every story under the story root (`glob`, from Vite's root), by
 * file key. `updates`: all stories again whenever one is hot-updated; in a
 * build, nothing.
 */
export const storiesModule = (glob: string, hot: boolean): string =>
  [
    `import { Stream } from "effect"`,
    ...(hot ? [`import { replacements } from "${hotId}"`] : []),
    `const modules = import.meta.glob(${JSON.stringify(glob)}, { eager: true, import: "story" })`,
    `export const stories = Object.fromEntries(Object.values(modules).map((story) => [story.fileKey, story]))`,
    hot
      ? `export const updates = Stream.map(replacements, (replaced) => ({ ...stories, ...replaced }))`
      : `export const updates = Stream.empty`,
    ""
  ].join("\n")

/**
 * The stories replaced since the page loaded, by file key; every subscriber
 * of `replacements` gets them all after each replacement.
 */
export const hotModule = `import { Effect, Queue, Stream } from "effect"
const replaced = {}
const listeners = new Set()
export const replace = (story) => {
  replaced[story.fileKey] = story
  for (const listener of listeners) listener({ ...replaced })
}
export const replacements = Stream.callback((queue) =>
  Effect.acquireRelease(
    Effect.sync(() => {
      const listener = (all) => Queue.offerUnsafe(queue, all)
      listeners.add(listener)
      return listener
    }),
    (listener) => Effect.sync(() => listeners.delete(listener))
  )
)
`
