/**
 * Where the player was, kept for the tab across page reloads (a reload in
 * development, an accidental F5) in `sessionStorage`, which ends with the tab.
 */
import { SaveData } from "@sumi/core"
import { Context, Effect, Layer, Option, Schema } from "effect"

const SaveDataJson = Schema.fromJsonString(SaveData)

export class ResumeStore extends Context.Service<ResumeStore, {
  readonly get: Effect.Effect<Option.Option<SaveData>>
  set(save: SaveData): Effect.Effect<void>
  readonly clear: Effect.Effect<void>
}>()("@sumi/web/resume/ResumeStore") {
  /** In `sessionStorage` under `sumi/<game>/resume`. A missing, unreadable or unwritable entry is none. */
  static readonly layerSessionStorage = (game: string): Layer.Layer<ResumeStore> => {
    const key = `sumi/${game}/resume`
    return Layer.succeed(ResumeStore, ResumeStore.of({
      get: Effect.sync(() => sessionStorage.getItem(key)).pipe(
        Effect.flatMap((text) => text === null ? Effect.succeed(Option.none()) : Effect.asSome(Schema.decodeEffect(SaveDataJson)(text))),
        Effect.orElseSucceed(Option.none<SaveData>)
      ),
      set: (save) =>
        Schema.encodeEffect(SaveDataJson)(save).pipe(
          Effect.flatMap((text) => Effect.sync(() => sessionStorage.setItem(key, text))),
          Effect.ignore
        ),
      clear: Effect.sync(() => sessionStorage.removeItem(key))
    }))
  }

  /** In memory, for tests. */
  static readonly layerMemory = (initial: Option.Option<SaveData> = Option.none()): Layer.Layer<ResumeStore> =>
    Layer.sync(ResumeStore, () => {
      let saved = initial
      return ResumeStore.of({
        get: Effect.sync(() => saved),
        set: (save) => Effect.sync(() => { saved = Option.some(save) }),
        clear: Effect.sync(() => { saved = Option.none() })
      })
    })
}
