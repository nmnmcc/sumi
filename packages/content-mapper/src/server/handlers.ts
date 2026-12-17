/** What the mapper answers TypeScript: Markdown in, the compiled module and its span map out. */
import { compile, diagnosticSource, fileKeyOf } from "@sumi/compiler"
import { Effect, Option } from "effect"
import { ContentMapperRpcs, type TransformParams, type TransformResult } from "../domain/Protocol.ts"
import { Projects } from "./Projects.ts"

export const layer = ContentMapperRpcs.toLayer(Effect.gen(function*() {
  const projects = yield* Projects

  return ContentMapperRpcs.of({
    // Offsets are those of JavaScript strings, which TypeScript offers too.
    initialize: () => Effect.succeed({ positionEncoding: "utf-16", diagnosticSource }),
    openProject: (params) => projects.open(params),
    closeProject: ({ projectHandle }) => projects.close(projectHandle).pipe(Effect.as(null)),
    transform: Effect.fn("ContentMapper.transform")(function*({ fileName, content, projectHandle }: TransformParams) {
      const options = yield* projects.options(projectHandle).pipe(Effect.orDie)
      // Other Markdown (a README) is not a story: an empty module, nothing to report.
      if (Option.isNone(fileKeyOf(fileName, options))) return { text: "export {}\n", extension: ".ts", mappings: [], diagnostics: [] }
      const result = compile({ fileName, source: content, options })
      return {
        text: result.code,
        extension: ".ts",
        mappings: result.mappings,
        // TypeScript takes mapper diagnostics as errors; warnings stay with the CLI.
        diagnostics: result.diagnostics
          .filter((diagnostic) => diagnostic.category === "error")
          .map(({ code, messageText, start, length }) => ({ code, messageText, start, length }))
      } satisfies TransformResult
    })
  })
}))
