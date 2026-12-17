/**
 * Exporting a game's store to a save file and importing one (SPEC.md 8.2).
 * Importing writes the file's entries over the store's: slots in the file
 * replace the same slots, others stay.
 */
import { Array as Arr, Context, DateTime, Effect, Layer, Schema } from "effect"
import { KeyValueStore } from "effect/persistence"
import {
  NotASaveFile,
  OtherGameFile,
  prefix,
  type SaveFile,
  SaveFileError,
  SaveFileJson,
  StoreFailed
} from "../domain/SaveFile.ts"

const failed = (reason: SaveFileError["reason"]) => new SaveFileError({ reason })

export class SaveFiles extends Context.Service<SaveFiles, {
  /** Everything the game keeps in the store, as a save file. */
  readonly export: Effect.Effect<SaveFile, SaveFileError>
  /** Reads a save file's text and writes its entries; returns how many. */
  import(text: string): Effect.Effect<number, SaveFileError>
}>()("@sumi/web/saves/SaveFiles") {
  static readonly layer = (game: string): Layer.Layer<SaveFiles, never, KeyValueStore.KeyValueStore> =>
    Layer.effect(
      SaveFiles,
      Effect.gen(function*() {
        const store = KeyValueStore.prefix(yield* KeyValueStore.KeyValueStore, prefix(game))
        const storeFailed = (cause: unknown) => failed(new StoreFailed({ cause }))
        return SaveFiles.of({
          export: Effect.gen(function*() {
            const keys = yield* store.keys
            const values = yield* Effect.forEach(keys, (key) => store.get(key))
            return {
              format: 1 as const,
              game,
              exportedAt: DateTime.formatIso(yield* DateTime.now),
              entries: Object.fromEntries(
                Arr.zip(keys, values).flatMap(([key, value]) => value === undefined ? [] : [[key, value] as const])
              )
            }
          }).pipe(Effect.mapError(storeFailed), Effect.withSpan("SaveFiles.export")),
          import: Effect.fn("SaveFiles.import")(function*(text: string) {
            const file = yield* Schema.decodeUnknownEffect(SaveFileJson)(text).pipe(
              Effect.mapError((error) => failed(new NotASaveFile({ issue: error.message })))
            )
            if (file.game !== game) return yield* failed(new OtherGameFile({ game: file.game }))
            const entries = Object.entries(file.entries)
            yield* Effect.forEach(entries, ([key, value]) => store.set(key, value), { discard: true }).pipe(
              Effect.mapError(storeFailed)
            )
            return entries.length
          })
        })
      })
    )
}
