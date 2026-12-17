/** Where a project keeps its translations, and reading and writing them (SPEC.md 9.1). */
import { Translation } from "@sumi/core"
import { Effect, FileSystem, Path, Schema } from "effect"
import { TranslationUnusable } from "../domain/Problems.ts"

/** `locales/<locale>/story.json` in the project. */
export const fileOf = (path: Path.Path, projectRoot: string, locale: string): string =>
  path.join(projectRoot, "locales", locale, "story.json")

const TranslationJson = Schema.fromJsonString(Translation)

/** The translation in `file`; an empty one if there is no file yet. */
export const read = Effect.fn("TranslationFiles.read")(function*(file: string) {
  const fs = yield* FileSystem.FileSystem
  if (!(yield* fs.exists(file))) return {} satisfies Translation
  return yield* Schema.decodeUnknownEffect(TranslationJson)(yield* fs.readFileString(file)).pipe(
    Effect.mapError((error) => new TranslationUnusable({ file, issue: error.message }))
  )
})

/** Writes `translation` to `file` as JSON, one entry after another, two spaces deep. */
export const write = Effect.fn("TranslationFiles.write")(function*(file: string, translation: Translation) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  yield* fs.makeDirectory(path.dirname(file), { recursive: true })
  yield* fs.writeFileString(file, `${JSON.stringify(translation, null, 2)}\n`)
})
