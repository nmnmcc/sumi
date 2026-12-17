/**
 * The projects TypeScript has opened: each handle stands for one tsconfig and
 * the compiler options its `contentMappers` entry gives.
 */
import * as Path from "node:path"
import { type CompilerOptions, ProjectOptions } from "@sumi/compiler"
import { Context, Effect, HashMap, Layer, Option, Predicate, Ref, Schema, SchemaIssue } from "effect"
import type { OpenProjectParams, OpenProjectResult, OptionDiagnostic } from "../domain/Protocol.ts"

export class UnknownProject extends Schema.TaggedError<UnknownProject>()("UnknownProject", {
  projectHandle: Schema.String
}) {}

/** Diagnostic code of invalid mapper options (`sumi9000`). */
export const InvalidOptions = 9000

const standardIssues = SchemaIssue.makeFormatterStandardSchemaV1()

const optionDiagnostics = (issue: SchemaIssue.Issue): ReadonlyArray<OptionDiagnostic> =>
  standardIssues(issue).issues.map(({ message, path = [] }) => ({
    path: path.map((segment) => {
      const key = Predicate.isObject(segment) ? segment.key : segment
      return Predicate.isNumber(key) ? key : String(key)
    }),
    messageText: message,
    code: InvalidOptions
  }))

export class Projects extends Context.Service<Projects, {
  /** Remembers the project's options; invalid options are reported, and the defaults used. */
  open(params: OpenProjectParams): Effect.Effect<OpenProjectResult>
  close(projectHandle: string): Effect.Effect<void>
  options(projectHandle: string): Effect.Effect<CompilerOptions, UnknownProject>
}>()("@sumi/content-mapper/server/Projects") {
  static readonly layer = Layer.effect(
    Projects,
    Effect.gen(function*() {
      const projects = yield* Ref.make(HashMap.empty<string, CompilerOptions>())
      const decode = Schema.decodeUnknownEffect(ProjectOptions)
      const defaults = yield* decode({}).pipe(Effect.orDie)

      return Projects.of({
        open: Effect.fn("Projects.open")(function*({ configFileName, projectHandle, options }: OpenProjectParams) {
          const projectRoot = configFileName === "" ? process.cwd() : Path.dirname(configFileName)
          const [project, problems] = yield* decode(options ?? {}).pipe(
            Effect.map((project) => [project, []] as const),
            Effect.catchTag("SchemaError", ({ issue }) => Effect.succeed([defaults, optionDiagnostics(issue)] as const))
          )
          yield* Ref.update(projects, HashMap.set(projectHandle, { ...project, projectRoot }))
          return problems.length === 0 ? {} : { optionDiagnostics: problems }
        }),
        close: Effect.fn("Projects.close")(function*(projectHandle: string) {
          yield* Ref.update(projects, HashMap.remove(projectHandle))
        }),
        options: Effect.fn("Projects.options")(function*(projectHandle: string) {
          const project = HashMap.get(yield* Ref.get(projects), projectHandle)
          if (Option.isNone(project)) return yield* new UnknownProject({ projectHandle })
          return project.value
        })
      })
    })
  )
}
