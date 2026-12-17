/**
 * `@sumi/cli`: the `sumi` command, and the pieces other tools reuse — the
 * project's problems as TypeScript reports them, and translation extraction.
 */
export { diagnose, type Diagnostic, errors, fromCompiler, render, warnings } from "./checking/Diagnostics.ts"
export { sumi } from "./commands/sumi.ts"
export * from "./domain/Problems.ts"
export { GameModules } from "./loading/GameModules.ts"
export { type Extraction, extract, type GameTexts, type Source, sources } from "./translation/Extraction.ts"
export * as TranslationFiles from "./translation/TranslationFiles.ts"
