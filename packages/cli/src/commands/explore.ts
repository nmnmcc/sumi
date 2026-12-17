/**
 * `sumi explore`: plays every branch of the game from a new game, and
 * reports the endings, the paths that fail and the labels never reached.
 * Fails when a path fails.
 */
import * as Testing from "@sumi/core/testing"
import { Console, Effect } from "effect"
import { Command, Flag } from "effect/cli"
import { ExplorationFailed } from "../domain/Problems.ts"
import { GameModules } from "../loading/GameModules.ts"
import { gameLayer, projectFlag } from "./project.ts"

export const explore = Command.make("explore", {
  project: projectFlag,
  depth: Flag.Int("depth").pipe(
    Flag.withDescription("How many choices deep to go"),
    Flag.withDefault(6)
  )
}, Effect.fn("explore")(function*({ depth }) {
  const modules = yield* GameModules
  const game = yield* modules.game
  const stories = yield* modules.stories
  const found = yield* Testing.explore(stories, { maxDepth: depth }).pipe(Effect.provide(Testing.layer(game, stories)))

  yield* Console.log(`Endings reached: ${found.endings}`)
  if (found.truncated > 0) yield* Console.log(`Paths cut off at ${depth} choices: ${found.truncated}`)
  yield* Console.log(`Labels reached: ${found.visited.length} of ${found.visited.length + found.unvisited.length}`)
  for (const target of found.unvisited) yield* Console.log(`  not reached: ${target}`)
  for (const failure of found.failures) {
    // Choice indices as `@sumi/core/testing`'s `play` takes them, to reproduce the path.
    yield* Console.log(`Failed after choices [${failure.path.join(", ")}]: ${failure.message}`)
  }
  if (found.failures.length > 0) return yield* new ExplorationFailed({ failures: found.failures.length })
})).pipe(
  Command.withDescription("Play every branch and report endings, failures and labels never reached"),
  Command.provide(({ project }) => gameLayer(project))
)
