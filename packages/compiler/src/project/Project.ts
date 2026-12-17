/**
 * `@sumi/compiler/project`: a Sumi project as tools see it (SPEC.md 6). The
 * options come from the project's tsconfig, from the same `contentMappers`
 * entry TypeScript hands to the content mapper, so every tool compiles the
 * stories the editor checks.
 *
 * The tsconfig is read with TypeScript's own API, which resolves `extends`
 * (inherited `contentMappers` included) the way `tsc` does: with the
 * TypeScript this package depends on (`layer`), or with one the tool was
 * given, such as the editor's (`fromParsed`).
 */
import { Context, Effect, FileSystem, Layer, Path, Schema } from "effect"
import type { PlatformError } from "effect/PlatformError"
import { compile } from "../compile.ts"
import type { CompileResult } from "../domain/CompileResult.ts"
import { type CompilerOptions, ProjectOptions } from "../domain/CompilerOptions.ts"
import { Codes, type Diagnostic } from "../domain/Diagnostic.ts"

/** The package name of the content mapper entry that configures a Sumi project. */
export const mapperPackage = "@sumi/content-mapper"

export class ConfigNotFound extends Schema.TaggedError<ConfigNotFound>()("ConfigNotFound", { tsconfig: Schema.String }) {
  override get message(): string {
    return `No tsconfig at ${this.tsconfig}.`
  }
}

/** The tsconfig has no `contentMappers` entry for `@sumi/content-mapper`. */
export class NotConfigured extends Schema.TaggedError<NotConfigured>()("NotConfigured", { tsconfig: Schema.String }) {
  override get message(): string {
    return `${this.tsconfig} has no "contentMappers" entry for "${mapperPackage}".`
  }
}

export class InvalidOptions extends Schema.TaggedError<InvalidOptions>()("InvalidOptions", {
  tsconfig: Schema.String,
  issue: Schema.String
}) {
  override get message(): string {
    return `Invalid "${mapperPackage}" options in ${this.tsconfig}: ${this.issue}`
  }
}

export class ProjectError extends Schema.TaggedError<ProjectError>()("ProjectError", {
  reason: Schema.Union([ConfigNotFound, NotConfigured, InvalidOptions])
}) {
  override get message(): string {
    return this.reason.message
  }
}

/** The part of a parsed tsconfig this module reads. */
const MapperEntries = Schema.Struct({
  contentMappers: Schema.optional(Schema.NullOr(Schema.Array(Schema.Struct({
    package: Schema.String,
    options: Schema.optional(Schema.Unknown)
  }))))
})

export class Project extends Context.Service<Project, {
  /** Absolute path of the tsconfig. */
  readonly tsconfig: string
  readonly options: CompilerOptions
  /** Absolute paths of every story under the story root, in a stable order. */
  readonly stories: Effect.Effect<ReadonlyArray<string>, PlatformError>
  /**
   * Compiles one story, read from disk unless its `source` is given. Pictures
   * whose file does not exist are errors here (`PictureNotFound`): `compile`
   * itself does not look at files.
   */
  compile(fileName: string, source?: string): Effect.Effect<CompileResult, PlatformError>
}>()("@sumi/compiler/project/Project") {
  /** The project of `tsconfig` (default: `tsconfig.json` in `cwd`, which defaults to the process's). */
  static readonly layer = (input: {
    readonly tsconfig?: string
    readonly cwd?: string
  } = {}): Layer.Layer<Project, ProjectError, FileSystem.FileSystem | Path.Path> => Layer.effect(Project, make(input))

  /** A project with the given options, for tools that are told them rather than reading a tsconfig. */
  static readonly layerOptions = (options: CompilerOptions): Layer.Layer<Project, never, FileSystem.FileSystem | Path.Path> =>
    Layer.effect(Project, fromOptions("", options))

  /**
   * The project of a tsconfig parsed by a TypeScript the tool was given (an
   * editor's): `raw` is what that TypeScript's `parseConfigFile` returns as
   * `raw`, `extends` resolved.
   */
  static readonly fromParsed = (tsconfig: string, raw: unknown): Effect.Effect<Project["Service"], ProjectError, FileSystem.FileSystem | Path.Path> =>
    Effect.flatMap(entryOf(tsconfig, raw), (entry) => fromEntry(tsconfig, entry))
}

const fail = (reason: ProjectError["reason"]) => Effect.fail(new ProjectError({ reason }))

/** The tsconfig's raw JSON, read with the TypeScript this package depends on. */
const parse = Effect.fnUntraced(function*(tsconfig: string, cwd: string) {
  // Loaded here rather than imported: a tool that parses the tsconfig with a
  // TypeScript of its own (`fromParsed`) never loads a second one.
  const { API } = yield* Effect.promise(() => import("typescript/async"))
  const parsed = yield* Effect.acquireUseRelease(
    Effect.sync(() => new API({ cwd })),
    (api) => Effect.promise(() => api.parseConfigFile(tsconfig)),
    (api) => Effect.promise(() => api.close())
  )
  return parsed.raw
})

/** The `contentMappers` entry for Sumi in a parsed tsconfig. */
const entryOf = Effect.fnUntraced(function*(tsconfig: string, raw: unknown) {
  const entries = yield* Schema.decodeUnknownEffect(MapperEntries)(raw).pipe(
    Effect.map(({ contentMappers }) => contentMappers ?? []),
    Effect.mapError((error) => new ProjectError({ reason: new InvalidOptions({ tsconfig, issue: error.message }) }))
  )
  const entry = entries.find((entry) => entry.package === mapperPackage)
  return entry === undefined ? yield* fail(new NotConfigured({ tsconfig })) : entry
})

const fromEntry = Effect.fnUntraced(function*(tsconfig: string, entry: { readonly options?: unknown }) {
  const path = yield* Path.Path
  const options = yield* Schema.decodeUnknownEffect(ProjectOptions)(entry.options ?? {}).pipe(
    Effect.mapError((error) => new ProjectError({ reason: new InvalidOptions({ tsconfig, issue: error.message }) }))
  )
  return yield* fromOptions(tsconfig, { ...options, projectRoot: path.dirname(tsconfig) })
})

const make = Effect.fnUntraced(function*(input: { readonly tsconfig?: string; readonly cwd?: string }) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const tsconfig = path.resolve(input.cwd ?? ".", input.tsconfig ?? "tsconfig.json")
  if (!(yield* fs.exists(tsconfig).pipe(Effect.orElseSucceed(() => false)))) {
    return yield* fail(new ConfigNotFound({ tsconfig }))
  }
  const entry = yield* entryOf(tsconfig, yield* parse(tsconfig, path.dirname(tsconfig)))
  return yield* fromEntry(tsconfig, entry)
})

const fromOptions = Effect.fnUntraced(function*(tsconfig: string, options: CompilerOptions) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const storyRoot = path.resolve(options.projectRoot, options.storyRoot)
  return Project.of({
    tsconfig,
    options,
    stories: fs.glob("**/*.md", { root: storyRoot }).pipe(
      Effect.map((found) => found.map((relative) => path.join(storyRoot, relative))),
      Effect.withSpan("Project.stories")
    ),
    compile: Effect.fn("Project.compile")(function*(fileName: string, source?: string) {
      const result = compile({ fileName, source: source ?? (yield* fs.readFileString(fileName)), options })
      const pictures = result.manifest.assets.flatMap((asset) =>
        asset.path === null ? [] : [{ asset, file: path.join(storyRoot, asset.path) }]
      )
      const missing = yield* Effect.filter(
        pictures,
        ({ file }) => Effect.map(fs.exists(file), (exists) => !exists),
        { concurrency: "unbounded" }
      )
      return missing.length === 0 ? result : {
        ...result,
        diagnostics: [
          ...result.diagnostics,
          ...missing.map(({ asset, file }): Diagnostic => ({
            code: Codes.PictureNotFound,
            category: "error",
            messageText: `Picture file "${path.relative(options.projectRoot, file)}" does not exist.`,
            start: asset.start,
            length: asset.length
          }))
        ]
      }
    })
  })
})

