import { defineCharacter, defineGame } from "@sumi/core"
import { Schema } from "effect"

export default defineGame({
  id: "vite-fixture",
  locale: "zh-Hans",
  title: "Fixture",
  state: Schema.Struct({ visits: Schema.Number }),
  initial: { visits: 0 },
  cast: { 我: defineCharacter({ name: "我" }) },
  start: "start.md"
})
