/**
 * The player's preferences, kept in the game's store under
 * `sumi/<game>/preferences`. Unreadable or missing preferences are the
 * defaults: a bad entry must not keep the game from starting.
 */
import type { Game } from "@sumi/core"
import { Context, Effect, Layer, Option, Stream, SubscriptionRef } from "effect"
import { KeyValueStore } from "effect/persistence"
import * as Preferences from "../../domain/Preferences.ts"
import { prefix, StoreFailed } from "../../domain/SaveFile.ts"

export class PreferencesStore extends Context.Service<PreferencesStore, {
  readonly current: Effect.Effect<Preferences.Preferences>
  /** The current preferences, then each change. */
  readonly changes: Stream.Stream<Preferences.Preferences>
  set(preferences: Preferences.Preferences): Effect.Effect<void, StoreFailed>
}>()("@sumi/web/preferences/PreferencesStore") {
  static readonly layer = (game: Game.Any): Layer.Layer<PreferencesStore, never, KeyValueStore.KeyValueStore> =>
    Layer.effect(
      PreferencesStore,
      Effect.gen(function*() {
        const store = KeyValueStore.toSchemaStore(
          KeyValueStore.prefix(yield* KeyValueStore.KeyValueStore, prefix(game.id)),
          Preferences.Preferences
        )
        const stored = yield* store.get("preferences").pipe(
          Effect.catch((error) => Effect.as(Effect.logWarning("Unreadable preferences; using the defaults", error), Option.none()))
        )
        const ref = yield* SubscriptionRef.make(Option.getOrElse(stored, () => Preferences.defaults(game.settings)))
        return PreferencesStore.of({
          current: SubscriptionRef.get(ref),
          changes: SubscriptionRef.changes(ref),
          set: Effect.fn("PreferencesStore.set")(function*(preferences) {
            yield* store.set("preferences", preferences).pipe(Effect.mapError((cause) => new StoreFailed({ cause })))
            yield* SubscriptionRef.set(ref, preferences)
          })
        })
      })
    )
}
