/** `@sumi/compiler`: Markdown stories → TypeScript modules (SPEC.md section 3). */

// Data
export { CompilerOptions, fileKeyOf, gameImport, ProjectOptions } from "./domain/CompilerOptions.ts"
export {
  CompileInput,
  CompileResult,
  SourceMap,
  sourceOffset,
  SpanMapFeature,
  SpanMapKind,
  SpanMapSegment
} from "./domain/CompileResult.ts"
export { Category, Codes, Diagnostic, source as diagnosticSource } from "./domain/Diagnostic.ts"
export * as Story from "./domain/Story.ts"
export { readingOrder, StoryManifest } from "./domain/StoryManifest.ts"
export * as TextEdit from "./domain/TextEdit.ts"

// Functions
export { compile } from "./compile.ts"
export { pinLineIds } from "./pin.ts"
export { parse, type Parsed } from "./parse/document.ts"
export { hash as lineHash } from "./parse/lineIds.ts"
