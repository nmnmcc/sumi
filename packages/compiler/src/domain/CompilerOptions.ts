/**
 * Compiler options, shared by every tool through the `@sumi/content-mapper`
 * entry of a project's tsconfig `contentMappers`, and the paths they resolve.
 */
import * as Path from "node:path"
import { Effect, Option, Schema } from "effect"

export const CompilerOptions = Schema.Struct({
  /** Absolute directory the other paths are relative to (the tsconfig's / Vite root). */
  projectRoot: Schema.String,
  /** Directory holding the stories; story file keys are relative to it. */
  storyRoot: Schema.String.pipe(Schema.withDecodingDefaultKey(Effect.succeed("story"))),
  /** Module whose default export is the game (`defineGame`). */
  gameModule: Schema.String.pipe(Schema.withDecodingDefaultKey(Effect.succeed("src/game.ts"))),
  runtimeModule: Schema.String.pipe(Schema.withDecodingDefaultKey(Effect.succeed("@sumi/core/story")))
})
export type CompilerOptions = typeof CompilerOptions.Type

/** The options without `projectRoot`, as written in tsconfig / passed to tools. */
export const ProjectOptions = CompilerOptions.mapFields(({ projectRoot: _, ...rest }) => rest)
export type ProjectOptions = typeof ProjectOptions.Type

const toPosix = (path: string): string => path.split(Path.sep).join("/")

/** The story's key relative to the story root, or none for a file outside it. */
export const fileKeyOf = (fileName: string, options: CompilerOptions): Option.Option<string> => {
  const relative = Path.relative(Path.resolve(options.projectRoot, options.storyRoot), fileName)
  return relative === "" || relative.startsWith("..") || Path.isAbsolute(relative)
    ? Option.none()
    : Option.some(toPosix(relative))
}

/** The import specifier of the game module, relative to the story file. */
export const gameImport = (fileName: string, options: CompilerOptions): string => {
  const relative = toPosix(Path.relative(Path.dirname(fileName), Path.resolve(options.projectRoot, options.gameModule)))
  return relative.startsWith(".") ? relative : `./${relative}`
}
