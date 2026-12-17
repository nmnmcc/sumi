/**
 * A Markdown story → the JavaScript module Vite serves (SPEC.md 7): compiled
 * through the project (so missing pictures are errors), then stripped of its
 * types with Oxc, keeping a source map back to the Markdown.
 */
import { type CompileResult, type Diagnostic, sourceOffset } from "@sumi/compiler"
import { Project } from "@sumi/compiler/project"
import { Array as Arr, Effect, Order, Path, Schema } from "effect"
import { transformWithOxc } from "vite"
import * as Virtual from "./virtual.ts"

/** A problem in a story, at an offset of its Markdown. */
export const Problem = Schema.Struct({
  /** `sumi1002`, or the code of the tool that found it (`PARSE_ERROR`). */
  code: Schema.String,
  message: Schema.String,
  start: Schema.Int,
  /** 1-based. */
  line: Schema.Int,
  /** 0-based, in UTF-16 code units. */
  column: Schema.Int
})
export type Problem = typeof Problem.Type

/** A story that does not compile. */
export class StoryInvalid extends Schema.TaggedError<StoryInvalid>()("StoryInvalid", {
  fileName: Schema.String,
  errors: Schema.NonEmptyArray(Problem)
}) {
  override get message(): string {
    return this.errors.map((error) => `${error.message} (${error.code}, ${error.line}:${error.column + 1})`).join("\n")
  }
}

export interface Transformed {
  readonly code: string
  readonly map: Awaited<ReturnType<typeof transformWithOxc>>["map"]
  readonly warnings: ReadonlyArray<Problem>
  /** The story's pictures: adding, changing or removing one should transform it again. */
  readonly pictures: ReadonlyArray<string>
}

const problemAt = (source: string, code: string, message: string, start: number): Problem => {
  const lineStart = source.lastIndexOf("\n", start - 1) + 1
  return { code, message, start, line: source.slice(0, lineStart).split("\n").length, column: start - lineStart }
}

/** What Oxc throws: errors at offsets of the generated code. */
const OxcFailure = Schema.Struct({
  errors: Schema.NonEmptyArray(Schema.Struct({ code: Schema.String, message: Schema.String, pos: Schema.Int }))
})

/** Oxc's message is `[CODE] sentence` followed by a frame of the generated code; keep the sentence. */
const sentence = (message: string): string => message.replace(/^\[[A-Z_]+\] /, "").split("\n")[0]!

/** Strips the types. Syntax errors can only be in the story's TypeScript, and are reported there. */
const toJavaScript = (fileName: string, source: string, result: CompileResult, code: string) =>
  Effect.tryPromise({
    try: () => transformWithOxc(code, fileName, { lang: "ts", sourcemap: true }, result.sourceMap),
    catch: (error) => error
  }).pipe(
    Effect.catch((error) =>
      Effect.gen(function*() {
        const { errors } = yield* Effect.orDie(Schema.decodeUnknownEffect(OxcFailure)(error))
        return yield* new StoryInvalid({
          fileName,
          errors: Arr.map(errors, (error) =>
            problemAt(source, error.code, sentence(error.message), sourceOffset(result.mappings, error.pos))
          )
        })
      })
    )
  )

const byStart = Order.mapInput(Order.Number, (diagnostic: Diagnostic) => diagnostic.start)

export const transform = Effect.fn("transformStory")(function*(input: {
  readonly fileName: string
  readonly source: string
  /** Development: the module accepts its own hot updates and hands the new story to `virtual:sumi/stories`. */
  readonly hot: boolean
}) {
  const project = yield* Project
  const path = yield* Path.Path
  const { fileName, source } = input
  const result = yield* project.compile(fileName, source)
  const problems = (category: "error" | "warning") =>
    Arr.sort(result.diagnostics.filter((diagnostic) => diagnostic.category === category), byStart)
      .map((diagnostic) => problemAt(source, `sumi${diagnostic.code}`, diagnostic.messageText, diagnostic.start))
  const errors = problems("error")
  if (Arr.isReadonlyArrayNonEmpty(errors)) return yield* new StoryInvalid({ fileName, errors })
  const js = yield* toJavaScript(fileName, source, result, input.hot ? result.code + Virtual.hotFooter : result.code)
  const storyRoot = path.resolve(project.options.projectRoot, project.options.storyRoot)
  return {
    code: js.code,
    map: js.map,
    warnings: problems("warning"),
    pictures: result.manifest.assets.flatMap((asset) => asset.path === null ? [] : [path.join(storyRoot, asset.path)])
  } satisfies Transformed
})
