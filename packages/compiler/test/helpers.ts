import * as Fs from "node:fs"
import * as Path from "node:path"
import { compile, type CompileResult } from "../src/index.ts"

export const project = Path.join(import.meta.dirname, "fixtures/project")

export const options = { projectRoot: project, storyRoot: "story", gameModule: "src/game.ts", runtimeModule: "@sumi/core/story" }

/** Compiles `source` as if it were `story/<fileKey>`. */
export const compileStory = (fileKey: string, source: string): CompileResult =>
  compile({ fileName: Path.join(project, "story", fileKey), source, options })

export const fixture = (fileKey: string): { readonly source: string; readonly result: CompileResult } => {
  const source = Fs.readFileSync(Path.join(project, "story", fileKey), "utf8")
  return { source, result: compileStory(fileKey, source) }
}

/** Generated text of each mapped segment next to the source text it stands for. */
export const mappedPairs = (result: CompileResult, source: string) =>
  result.mappings.map(([v, vl, o, ol, kind]) => [result.code.slice(v, v + vl), source.slice(o, o + ol), kind] as const)
