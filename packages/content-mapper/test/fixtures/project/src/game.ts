import { defineCharacter, defineGame } from "@sumi/core"
import { Schema } from "effect"

export default defineGame({
  id: "content-mapper-fixture",
  locale: "zh-Hans",
  title: "Fixture",
  state: Schema.Struct({ money: Schema.Number, love: Schema.Number }),
  initial: { money: 120, love: 0 },
  cast: {
    爱丽丝: defineCharacter({ name: "爱丽丝", sprites: { 微笑: "alice/smile.png", 难过: null } }),
    我: defineCharacter({ name: "我" })
  },
  start: "start.md"
})
