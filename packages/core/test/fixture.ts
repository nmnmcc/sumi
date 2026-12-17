// Hand-written in the shape @sumi/compiler emits (SPEC 3.1).
import { Schema } from "effect"
import { defineCharacter, defineGame } from "../src/index.ts"
import * as Sumi from "../src/story/index.ts"
import { end, jump, show } from "../src/story/index.ts"

export const game = defineGame({
  id: "fixture",
  locale: "en-US",
  title: "Fixture",
  state: Schema.Struct({ love: Schema.Number, money: Schema.Number, roll: Schema.Number }),
  initial: { love: 0, money: 50, roll: 0 },
  cast: {
    alice: defineCharacter({ name: "Alice", color: "#f66", sprites: { smile: "alice/smile.png", sad: null } }),
    me: defineCharacter({ name: "Me" })
  },
  start: "a.md"
})

const { alice, me } = Sumi.cast(game)

export const a = Sumi.story(game, {
  fileKey: "a.md",
  anchors: ["", "start", "shop", "after"],
  labels: {
    "": function*() {
      yield* Sumi.narrate(Sumi.t("a.md:1", "Morning."))
    },
    start: function*($) {
      yield* Sumi.bg(Sumi.asset("bg/room.png"))
      yield* Sumi.run(show(alice, "smile", "left"))
      yield* Sumi.say(alice, Sumi.t("a.md:2", "Hello!"))
      yield* Sumi.express(alice, "sad")
      yield* Sumi.say(alice, Sumi.t("a.md:3", "You have {0} coins.", [$.money]))
      yield* Sumi.menu([
        Sumi.choice(Sumi.t("a.md:4", "Lend"), {}, function*() {
          return Sumi.goto("b.md#lend")
        }),
        Sumi.choice(Sumi.t("a.md:5", "Shop"), { enabled: $.money >= 100 }, function*() {
          return Sumi.goto("a.md#shop")
        }),
        Sumi.choice(Sumi.t("a.md:6", "Talk"), {}, function*() {
          yield* Sumi.call("b.md#chat")
        })
      ])
      yield* Sumi.run($.love += 1)
      $.roll = yield* Sumi.random(1, 1_000_000)
      yield* Sumi.narrate(Sumi.t("a.md:7", "Rolled {0}.", [$.roll]))
    },
    shop: function*() {
      yield* Sumi.narrate(Sumi.t("a.md:8", "Shop."))
      return Sumi.goto("a.md#after")
    },
    after: function*($) {
      yield* Sumi.narrate(Sumi.t("a.md:9", "Love {0}.", [$.love]), { variant: "quote" })
    }
  }
})

export const b = (chat = "Hi") =>
  Sumi.story(game, {
    fileKey: "b.md",
    anchors: ["", "lend", "chat"],
    labels: {
      "": function*() {},
      lend: function*($) {
        yield* Sumi.say(alice, Sumi.t("b.md:1", "Thanks!"))
        $.love += 2
        yield* Sumi.run(jump("a.md#after"))
        yield* Sumi.narrate(Sumi.t("b.md:2", "unreachable"))
      },
      chat: function*() {
        yield* Sumi.say(me, Sumi.t("b.md:3", chat))
        return end()
      }
    }
  })

export const stories = { "a.md": a, "b.md": b() }
