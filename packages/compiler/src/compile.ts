/**
 * Markdown story → TypeScript module, span map, source map, manifest and
 * diagnostics. A pure function that never fails: problems are diagnostics,
 * and code is produced for whatever could be read.
 */
import * as Path from "node:path"
import { Option } from "effect"
import { manifest } from "./emit/manifest.ts"
import { module } from "./emit/module.ts"
import * as Doc from "./emit/Doc.ts"
import { Codes, type Diagnostic } from "./domain/Diagnostic.ts"
import type { CompileInput, CompileResult } from "./domain/CompileResult.ts"
import { fileKeyOf, gameImport } from "./domain/CompilerOptions.ts"
import { parse } from "./parse/document.ts"

export const compile = ({ fileName, source, options }: CompileInput): CompileResult => {
  const located = fileKeyOf(fileName, options)
  const fileKey = Option.getOrElse(located, () => Path.basename(fileName))
  const parsed = parse(source, fileKey)
  const rendered = Doc.render(
    module(parsed.story, { gameImport: gameImport(fileName, options), runtimeModule: options.runtimeModule }),
    { source, sourceName: Path.basename(fileName) }
  )
  const outside: ReadonlyArray<Diagnostic> = Option.isSome(located) ? [] : [{
    code: Codes.OutsideStoryRoot,
    category: "warning",
    messageText: `This story is outside the story root "${options.storyRoot}"; it is keyed "${fileKey}".`,
    start: 0,
    length: 0
  }]
  return {
    ...rendered,
    manifest: manifest(parsed.story, source),
    diagnostics: [...outside, ...parsed.diagnostics]
  }
}
