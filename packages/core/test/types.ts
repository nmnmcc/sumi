// Type-level checks: compiled by `tsc -p packages/core`, never run.
import { Context, Layer, Schema } from "effect"
import { defineCharacter, defineGame } from "../src/index.ts"
import * as Sumi from "../src/story/index.ts"
import { show } from "../src/story/index.ts"
import { game } from "./fixture.ts"

const { alice, me } = Sumi.cast(game)

export const ok = Sumi.story(game, {
  fileKey: "types.md",
  labels: {
    l: function*($) {
      yield* show(alice, "smile")
      yield* show(alice, "sad", "right")
      // Places on the stage are identifiers, the same in every language.
      // @ts-expect-error
      yield* show(alice, "sad", "droite")
      yield* Sumi.say(alice, Sumi.t("x", "x"), { expr: "sad" })
      yield* Sumi.say(Sumi.speaker("???"), Sumi.t("x", "x"))
      $.love += 1
      return Sumi.goto("a.md")
    }
  }
})

export const bad = Sumi.story(game, {
  fileKey: "bad.md",
  labels: {
    l: function*($) {
      // @ts-expect-error unknown expression
      yield* show(alice, "angry")
      // @ts-expect-error a character without sprites has no expressions
      yield* Sumi.say(me, Sumi.t("x", "x"), { expr: "smile" })
      // @ts-expect-error not in the State schema
      $.hp = 1
      // @ts-expect-error wrong type
      $.love = "a lot"
    },
    // A label (choice bodies included) may only use services the game provides;
    // TypeScript reports it on the label, which the compiler maps to the heading.
    // @ts-expect-error Shop is not provided by `game`
    noShop: function*() {
      yield* Sumi.menu([Sumi.choice(Sumi.t("x", "x"), {}, function*() { yield* Shop })])
    }
  }
})

class Shop extends Context.Service<Shop, { readonly open: boolean }>()("Shop") {}
// A game whose stories may use an extra service must provide it.
export const withServices = defineGame({
  id: "g",
  locale: "en-US",
  title: "g",
  state: Schema.Struct({}),
  initial: {},
  cast: { x: defineCharacter({ name: "X" }) },
  start: "a.md",
  layer: Layer.succeed(Shop, { open: true })
})

export const usesShop = Sumi.story(withServices, {
  fileKey: "shop.md",
  labels: {
    l: function*() {
      yield* Sumi.menu([Sumi.choice(Sumi.t("x", "x"), {}, function*() { yield* Shop })])
    }
  }
})
