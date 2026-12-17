/**
 * The game and its stories, run in Node (SPEC.md 10): a module hook compiles
 * each story under the story root as it is imported, and Node strips the
 * types of the result, as it does for `src/game.ts`. Vite is not involved, so
 * the game must not use anything only Vite provides.
 *
 * The hook is the process's while the layer is in scope; modules Node has
 * loaded stay loaded.
 */
import { readFileSync } from "node:fs"
import { registerHooks } from "node:module"
import { fileURLToPath, pathToFileURL } from "node:url"
import { compile, fileKeyOf } from "@sumi/compiler"
import { Project } from "@sumi/compiler/project"
import type { Game, Stories } from "@sumi/core"
import { Context, Effect, Layer, Option, Path } from "effect"
import { ProjectUnusable } from "../domain/Problems.ts"

export class GameModules extends Context.Service<GameModules, {
  /** The default export of the game module. */
  readonly game: Effect.Effect<Game.Any, ProjectUnusable>
  /** Every story under the story root, by file key. */
  readonly stories: Effect.Effect<Stories.Any, ProjectUnusable>
}>()("@sumi/cli/loading/GameModules") {
  static readonly layer: Layer.Layer<GameModules, never, Project | Path.Path> = Layer.effect(
    GameModules,
    Effect.gen(function*() {
      const project = yield* Project
      const path = yield* Path.Path
      const { options } = project

      yield* Effect.acquireRelease(
        Effect.sync(() =>
          registerHooks({
            load: (url, context, nextLoad) => {
              const fileName = url.startsWith("file:") && url.endsWith(".md") ? fileURLToPath(url) : null
              if (fileName === null || Option.isNone(fileKeyOf(fileName, options))) return nextLoad(url, context)
              const { code } = compile({ fileName, source: readFileSync(fileName, "utf8"), options })
              return { format: "module-typescript", source: code, shortCircuit: true }
            }
          })
        ),
        (hooks) => Effect.sync(() => hooks.deregister())
      )

      const relative = (file: string) => path.relative(options.projectRoot, file)
      const load = (file: string) =>
        Effect.tryPromise({
          try: () => import(pathToFileURL(file).href) as Promise<Record<string, unknown>>,
          catch: (cause) =>
            new ProjectUnusable({
              message: `${relative(file)} could not be loaded: ${cause instanceof Error ? cause.message : String(cause)}`
            })
        })

      const gameModule = path.resolve(options.projectRoot, options.gameModule)
      const game = yield* Effect.cached(Effect.flatMap(load(gameModule), (module) =>
        module.default === undefined
          ? Effect.fail(new ProjectUnusable({ message: `${relative(gameModule)} has no default export (\`defineGame(...)\`).` }))
          : Effect.succeed(module.default as Game.Any)))

      const stories = yield* Effect.cached(Effect.gen(function*() {
        const files = yield* project.stories.pipe(
          Effect.mapError((error) => new ProjectUnusable({ message: `The stories could not be listed: ${error.message}` }))
        )
        const loaded = yield* Effect.forEach(files, (file) =>
          Effect.map(load(file), (module) => [Option.getOrThrow(fileKeyOf(file, options)), module.story] as const))
        return Object.fromEntries(loaded) as Stories.Any
      }))

      return GameModules.of({ game, stories })
    })
  )
}
