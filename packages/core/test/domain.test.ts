import { assert, describe, it } from "@effect/vitest"
import { Effect, Option, Schema } from "effect"
import { Engine, SaveData, Settings, ViewModel } from "../src/index.ts"
import * as Testing from "../src/testing/index.ts"
import { game, stories } from "./fixture.ts"

describe("domain schemas", () => {
  it.effect("the view model and save data the engine produces are what their schemas say", () =>
    Effect.gen(function*() {
      const engine = yield* Engine
      yield* engine.start()
      const view = yield* Testing.play(["advance", "advance", "advance"])
      assert.deepStrictEqual(Schema.decodeUnknownSync(ViewModel)(view), view)
      const save = Option.getOrThrow(yield* engine.snapshot)
      const json = JSON.parse(JSON.stringify(Schema.encodeSync(Schema.toCodecJson(SaveData))(save)))
      assert.deepStrictEqual(Schema.decodeUnknownSync(Schema.toCodecJson(SaveData))(json), save)
    }).pipe(Effect.provide(Testing.layer(game, stories))))

  it("game settings are valid settings", () => {
    assert.deepStrictEqual(Schema.decodeUnknownSync(Settings)(game.settings), game.settings)
  })
})
