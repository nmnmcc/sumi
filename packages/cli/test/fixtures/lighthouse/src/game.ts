import { defineCharacter, defineGame } from "@sumi/core"
import { Schema } from "effect"

export default defineGame({
  id: "lighthouse",
  locale: "en-US",
  title: "The Lighthouse",
  state: Schema.Struct({ lamp: Schema.Boolean, coins: Schema.Number }),
  initial: { lamp: false, coins: 1200 },
  cast: { mira: defineCharacter({ name: "Mira", color: "#7cc" }) },
  start: "start.md"
})
