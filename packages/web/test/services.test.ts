import { assert, describe, it } from "@effect/vitest"
import { Effect, Layer } from "effect"
import { KeyValueStore } from "effect/persistence"
import * as Preferences from "../src/domain/Preferences.ts"
import { PreferencesStore } from "../src/preferences/services/PreferencesStore.ts"
import { SaveFiles } from "../src/saves/SaveFiles.ts"
import { game } from "./fixture.ts"

const withStore = (entries: Record<string, string>) =>
  Layer.effectDiscard(Effect.flatMap(
    Effect.service(KeyValueStore.KeyValueStore),
    (store) => Effect.forEach(Object.entries(entries), ([key, value]) => store.set(key, value), { discard: true })
  )).pipe(Layer.provideMerge(KeyValueStore.layerMemory))

describe("PreferencesStore", () => {
  it.effect("starts from the game's settings, and from them again when the stored entry is unreadable", () =>
    Effect.gen(function*() {
      const preferences = yield* PreferencesStore
      assert.deepStrictEqual(yield* preferences.current, Preferences.defaults(game.settings))
    }).pipe(Effect.provide(PreferencesStore.layer(game).pipe(
      Layer.provide(withStore({ "sumi/web-fixture/preferences": "{ not json" }))
    ))))

  it.effect("keeps what the player sets, as JSON in the game's part of the store", () =>
    Effect.gen(function*() {
      const preferences = yield* PreferencesStore
      const next = { ...Preferences.defaults(game.settings), textSpeed: Infinity, voiceVolume: 0.5 }
      yield* preferences.set(next)
      assert.deepStrictEqual(yield* preferences.current, next)
      const store = yield* KeyValueStore.KeyValueStore
      assert.include(yield* store.get("sumi/web-fixture/preferences"), `"textSpeed":"Infinity"`)
    }).pipe(Effect.provide(PreferencesStore.layer(game).pipe(Layer.provideMerge(KeyValueStore.layerMemory)))))
})

describe("SaveFiles", () => {
  const layer = SaveFiles.layer(game.id).pipe(Layer.provideMerge(withStore({
    "sumi/web-fixture/saves/1": "one",
    "sumi/web-fixture/preferences": "{}",
    "sumi/another/saves/1": "not ours"
  })))

  it.effect("exports only this game's entries, without the prefix", () =>
    Effect.gen(function*() {
      const file = yield* (yield* SaveFiles).export
      assert.strictEqual(file.game, "web-fixture")
      assert.deepStrictEqual(file.entries, { "saves/1": "one", preferences: "{}" })
    }).pipe(Effect.provide(layer)))

  it.effect("imports over the same slots and keeps the others; refuses anything else", () =>
    Effect.gen(function*() {
      const files = yield* SaveFiles
      const store = yield* KeyValueStore.KeyValueStore
      const file = (game: string, entries: Record<string, string>) =>
        JSON.stringify({ format: 1, game, exportedAt: "2026-12-17T00:00:00.000Z", entries })

      assert.strictEqual(yield* files.import(file("web-fixture", { "saves/2": "two", "saves/1": "uno" })), 2)
      assert.strictEqual(yield* store.get("sumi/web-fixture/saves/1"), "uno")
      assert.strictEqual(yield* store.get("sumi/web-fixture/saves/2"), "two")
      assert.strictEqual(yield* store.get("sumi/web-fixture/preferences"), "{}")

      const reason = (text: string) => Effect.map(Effect.flip(files.import(text)), (error) => error.reason._tag)
      assert.strictEqual(yield* reason(file("another", {})), "OtherGameFile")
      assert.strictEqual(yield* reason("{ not json"), "NotASaveFile")
      assert.strictEqual(yield* reason(JSON.stringify({ format: 2, game: "web-fixture", entries: {} })), "NotASaveFile")
      assert.strictEqual(yield* store.get("sumi/another/saves/1"), "not ours")
    }).pipe(Effect.provide(layer)))
})
