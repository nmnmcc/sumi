// Hand-written in the shape @sumi/compiler emits (SPEC 3.1). Written in
// Simplified Chinese, translated into English and Arabic.
import { defineCharacter, defineGame, type Translation } from "@sumi/core"
import * as Sumi from "@sumi/core/story"
import { Schema } from "effect"

export const game = defineGame({
  id: "web-fixture",
  locale: "zh-Hans",
  title: "雨夜",
  state: Schema.Struct({ visits: Schema.Number }),
  initial: { visits: 0 },
  cast: { me: defineCharacter({ name: "我" }) },
  start: "a.md"
})

const { me } = Sumi.cast(game)

export const a = Sumi.story(game, {
  fileKey: "a.md",
  anchors: ["", "left", "right"],
  labels: {
    "": function*() {
      yield* Sumi.bg(Sumi.asset("bg/room.png"))
      yield* Sumi.narrate(Sumi.t("a.md:1", "下雨了。"))
      yield* Sumi.say(me, Sumi.t("a.md:2", "回家吧。"))
      yield* Sumi.menu([
        Sumi.choice(Sumi.t("a.md:3", "走左边"), {}, function*() {
          return Sumi.goto("a.md#left")
        }),
        Sumi.choice(Sumi.t("a.md:4", "锁着的门"), { enabled: false }, function*() {
          return Sumi.goto("a.md#left")
        }),
        Sumi.choice(Sumi.t("a.md:5", "走右边"), {}, function*() {
          return Sumi.goto("a.md#right")
        })
      ])
    },
    left: function*() {
      yield* Sumi.narrate(Sumi.t("a.md:6", "左边的路。"))
      return Sumi.end()
    },
    right: function*() {
      yield* Sumi.narrate(Sumi.t("a.md:7", "右边的路。"))
    }
  }
})

export const stories = { "a.md": a }

export const english: Translation = {
  "game:title": { source: "雨夜", text: "Rainy Night" },
  "cast:me": { source: "我", text: "Me" },
  "a.md:1": { source: "下雨了。", text: "It's raining." },
  "a.md:2": { source: "回家吧。", text: "Let's go home." },
  "a.md:3": { source: "走左边", text: "Go left" },
  "a.md:4": { source: "锁着的门", text: "The locked door" },
  "a.md:5": { source: "走右边", text: "Go right" },
  "a.md:6": { source: "左边的路。", text: "The left road." },
  "a.md:7": { source: "右边的路。", text: "The right road." }
}

export const arabic: Translation = {
  "game:title": { source: "雨夜", text: "ليلة ممطرة" },
  "cast:me": { source: "我", text: "أنا" },
  "a.md:1": { source: "下雨了。", text: "إنها تمطر." },
  "a.md:2": { source: "回家吧。", text: "لنعد إلى البيت." },
  "a.md:3": { source: "走左边", text: "اذهب يسارًا" },
  "a.md:4": { source: "锁着的门", text: "الباب المقفل" },
  "a.md:5": { source: "走右边", text: "اذهب يمينًا" },
  "a.md:6": { source: "左边的路。", text: "الطريق الأيسر." },
  "a.md:7": { source: "右边的路。", text: "الطريق الأيمن." }
}

export const translations = {
  "en-US": () => Promise.resolve(english),
  "ar-SA": () => Promise.resolve(arabic)
}
