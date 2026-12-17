/**
 * Every problem of a project, as TypeScript reports problems (SPEC.md 10).
 *
 * TypeScript's diagnostics are read file by file through its API: `tsc`
 * reports a content mapper's diagnostics as syntax errors, and then no type
 * error of the program at all; per file, the API reports both. To them go
 * what only the compiler reports: warnings (the content mapper reports
 * errors only) and pictures whose file is missing (`Project.compile` sees
 * files, the content mapper doesn't).
 */
import { Codes, type Diagnostic as SumiDiagnostic, diagnosticSource } from "@sumi/compiler"
import { Project } from "@sumi/compiler/project"
import { Effect, FileSystem } from "effect"
import {
  API,
  type Diagnostic,
  DiagnosticCategory,
  type FormatDiagnosticsHost,
  formatDiagnostics,
  formatDiagnosticsWithColorAndContext,
  sortAndDeduplicateDiagnostics
} from "typescript/async"
import { ProjectUnusable } from "../domain/Problems.ts"

export type { Diagnostic }

/** Zero-based line and UTF-16 character of `offset` in a text whose lines start at `starts`. */
const position = (starts: ReadonlyArray<number>, offset: number) => {
  let line = 0
  while (line + 1 < starts.length && starts[line + 1]! <= offset) line++
  return { line, character: offset - starts[line]! }
}

/** A compiler diagnostic of the Markdown `fileName` (whose text is `source`) as TypeScript gives one. */
export const fromCompiler = (fileName: string, source: string, diagnostic: SumiDiagnostic): Diagnostic => {
  const lines = source.split("\n")
  const starts = [0]
  for (const line of lines) starts.push(starts.at(-1)! + line.length + 1)
  const startPosition = position(starts, diagnostic.start)
  const endPosition = position(starts, diagnostic.start + diagnostic.length)
  return {
    fileName: fileName as Diagnostic["fileName"] & string,
    pos: diagnostic.start,
    end: diagnostic.start + diagnostic.length,
    startPosition,
    endPosition,
    sourceLines: lines.slice(startPosition.line, endPosition.line + 1)
      .map((text, i) => ({ line: startPosition.line + i, text: text.replace(/\r$/, "") })),
    code: diagnostic.code,
    category: diagnostic.category === "error" ? DiagnosticCategory.Error : DiagnosticCategory.Warning,
    source: diagnosticSource,
    text: diagnostic.messageText
  }
}

/** The project's problems, sorted by file and position. */
export const diagnose = Effect.gen(function*() {
  const project = yield* Project
  const fs = yield* FileSystem.FileSystem
  const api = yield* Effect.acquireRelease(
    Effect.sync(() => new API({ cwd: project.options.projectRoot, runExternalCode: true })),
    (api) => Effect.promise(() => api.close())
  )
  const typescript = yield* Effect.tryPromise({
    try: async () => {
      const snapshot = await api.createSnapshot({ openProjects: [project.tsconfig] })
      const program = snapshot.getConfiguredProject(project.tsconfig)?.program
      if (program === undefined) throw new Error(`TypeScript did not open ${project.tsconfig}`)
      const files = program.getRootFileNames()
      return [
        ...await program.getConfigFileParsingDiagnostics(),
        ...await program.getProgramDiagnostics(),
        ...await program.getSyntacticDiagnostics(files),
        ...await program.getSemanticDiagnostics(files)
      ]
    },
    catch: (cause) => new ProjectUnusable({ message: `TypeScript could not check the project: ${String(cause)}` })
  })

  const stories = yield* project.stories
  const compiler = yield* Effect.forEach(stories, (fileName) =>
    Effect.gen(function*() {
      const source = yield* fs.readFileString(fileName)
      const { diagnostics } = yield* project.compile(fileName, source)
      return diagnostics
        .filter((d) => d.category === "warning" || d.code === Codes.PictureNotFound)
        .map((d) => fromCompiler(fileName, source, d))
    }), { concurrency: "unbounded" })

  return sortAndDeduplicateDiagnostics([...typescript, ...compiler.flat()])
}).pipe(
  Effect.mapError((error) =>
    error._tag === "ProjectUnusable" ? error : new ProjectUnusable({ message: error.message })
  ),
  Effect.scoped
)

/** `diagnostics` as `tsc` prints them, with colours and the source when `pretty`, file names relative to `cwd`. */
export const render = (diagnostics: ReadonlyArray<Diagnostic>, options: { readonly cwd: string; readonly pretty: boolean }) => {
  const host: FormatDiagnosticsHost = {
    getCurrentDirectory: () => options.cwd,
    getCanonicalFileName: (fileName) => fileName,
    getNewLine: () => "\n"
  }
  return options.pretty ? formatDiagnosticsWithColorAndContext(diagnostics, host) : formatDiagnostics(diagnostics, host)
}

export const errors = (diagnostics: ReadonlyArray<Diagnostic>) =>
  diagnostics.filter((d) => d.category === DiagnosticCategory.Error).length

export const warnings = (diagnostics: ReadonlyArray<Diagnostic>) =>
  diagnostics.filter((d) => d.category === DiagnosticCategory.Warning).length
