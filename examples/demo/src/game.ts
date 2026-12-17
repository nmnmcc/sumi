/**
 * 末班车 (The Last Train): Sumi's demo game. Written in Simplified Chinese
 * (`locale`); its translations are in `../locales`, made with
 * `sumi i18n extract`.
 */
import { defineCharacter, defineGame } from "@sumi/core"
import { Schema } from "effect"

export default defineGame({
  id: "last-train",
  locale: "zh-Hans",
  title: "末班车",
  state: Schema.Struct({
    /** Minutes waited on the platform. */
    waited: Schema.Number,
    /** How much 阿遥 has come to trust you. */
    trust: Schema.Number,
    coins: Schema.Number,
    /** How late the stationmaster says the train is, in minutes. */
    delay: Schema.Number
  }),
  initial: { waited: 0, trust: 0, coins: 3, delay: 0 },
  cast: {
    阿遥: defineCharacter({
      name: "阿遥",
      color: "#e8a598",
      sprites: {
        平静: new URL("./art/ayao-calm.svg", import.meta.url).href,
        微笑: new URL("./art/ayao-smile.svg", import.meta.url).href,
        担心: new URL("./art/ayao-worried.svg", import.meta.url).href
      },
      defaultExpr: "平静"
    }),
    站长: defineCharacter({ name: "站长", color: "#9fc1d9" })
  },
  start: "start.md"
})
