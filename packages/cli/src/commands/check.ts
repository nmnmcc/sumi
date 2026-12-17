/** `sumi check`: every problem of the project, as `tsc` prints problems; fails when one is an error. */
import { Console, Effect, Option, Path } from "effect"
import { Command, Flag } from "effect/cli"
import { diagnose, errors, render, warnings } from "../checking/Diagnostics.ts"
import { ChecksFailed } from "../domain/Problems.ts"
import { projectFlag, projectLayer } from "./project.ts"

export const check = Command.make("check", {
  project: projectFlag,
  pretty: Flag.Boolean("pretty").pipe(
    Flag.withDescription("Colours and the source of each problem (default: when printing to a terminal)"),
    Flag.optional
  )
}, Effect.fn("check")(function*({ pretty }) {
  const path = yield* Path.Path
  const diagnostics = yield* diagnose
  if (diagnostics.length > 0) {
    const colours = Option.getOrElse(pretty, () => process.stdout.isTTY === true)
    yield* Console.log(render(diagnostics, { cwd: path.resolve("."), pretty: colours }).trimEnd())
  }
  const failed = errors(diagnostics)
  const warned = warnings(diagnostics)
  if (failed > 0) return yield* new ChecksFailed({ errors: failed, warnings: warned })
  yield* Console.log(warned === 0 ? "No problems." : `No errors; ${warned} warning${warned === 1 ? "" : "s"}.`)
})).pipe(
  Command.withDescription("Type-check the stories and the game, and report what the compiler finds"),
  Command.provide(({ project }) => projectLayer(project))
)
