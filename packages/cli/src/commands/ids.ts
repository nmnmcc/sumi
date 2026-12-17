/**
 * `sumi ids pin`: writes each line's id into the story (`<!-- #id -->`), as
 * it is now, so editing the line later keeps its id: its translations and
 * voice stay attached (SPEC.md 10).
 */
import { fileKeyOf, pinLineIds, TextEdit } from "@sumi/compiler"
import { Project } from "@sumi/compiler/project"
import { Console, Effect, FileSystem, Option } from "effect"
import { Command } from "effect/cli"
import { projectFlag, projectLayer } from "./project.ts"

const pin = Command.make("pin", { project: projectFlag }, Effect.fn("ids pin")(function*() {
  const project = yield* Project
  const fs = yield* FileSystem.FileSystem
  let lines = 0
  let files = 0
  for (const file of yield* project.stories) {
    const source = yield* fs.readFileString(file)
    const edits = pinLineIds(source, Option.getOrThrow(fileKeyOf(file, project.options)))
    if (edits.length === 0) continue
    yield* fs.writeFileString(file, TextEdit.apply(source, edits))
    lines += edits.length
    files += 1
  }
  yield* Console.log(
    lines === 0 ? "Every line id is pinned already." : `Pinned ${lines} line id${lines === 1 ? "" : "s"} in ${files} file${files === 1 ? "" : "s"}.`
  )
})).pipe(
  Command.withDescription("Write every line's id into its story, so that editing the line keeps it"),
  Command.provide(({ project }) => projectLayer(project))
)

export const ids = Command.make("ids").pipe(
  Command.withDescription("Line ids"),
  Command.withSubcommands([pin])
)
