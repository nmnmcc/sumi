import { describe, expect, it } from "vitest"
import { lineHash, parse } from "../src/index.ts"
import { fixture } from "./helpers.ts"

const story = (source: string) => parse(source, "t.md").story

describe("labels", () => {
  it("are headings, anchored like GitHub, with the preamble first when it has content", () => {
    const { labels, title } = story("# Title\n\nHi.\n\n## 清晨 好\n\n## A\n\n## A\n")
    expect(title).toBe("Title")
    expect(labels.map((l) => [l.name, l.anchor])).toEqual([["", ""], ["清晨 好", "清晨-好"], ["A", "a"], ["A", "a-1"]])
  })

  // Measured in VS Code 1.149's Markdown anchor completions, which agree with GitHub: every heading takes a slug.
  it("count the title and headings that are not labels when anchors repeat", () => {
    const { labels } = story("# A\n\n## A\n\n> ### A\n\n## A\n")
    expect(labels.map((l) => [l.name, l.anchor])).toEqual([["A", "a-1"], ["A", "a-3"]])
  })

  it("puts preamble code at module scope", () => {
    const parsed = story("```ts\nconst x = 1\n```\n\n## a\n\n```ts\nconst y = 2\n```\n")
    expect(parsed.module.map((c) => c.code)).toEqual(["const x = 1"])
    expect(parsed.labels.map((l) => l.anchor)).toEqual(["a"])
    expect(parsed.labels[0]?.body[0]?._tag).toBe("Block")
  })
})

describe("lines", () => {
  const lines = (source: string) => story(source).labels.flatMap((l) => l.body).filter((s) => s._tag === "Line")

  it("reads dialogue, expressions, anonymous speakers, narration and quotes", () => {
    const read = lines("**爱丽丝**：早。\n\n**Bob**(sad): Hi.\n\n**？？？**：嗯\n\nRain.\n\n> Hmm.\n")
    expect(read.map((l) => [l.variant, l.speaker?.name ?? null, l.speaker?.cast ?? null, l.expr?.name ?? null, l.text.template])).toEqual([
      ["say", "爱丽丝", true, null, "早。"],
      ["say", "Bob", true, "sad", "Hi."],
      ["say", "？？？", false, null, "嗯"],
      ["narrate", null, null, null, "Rain."],
      ["quote", null, null, null, "Hmm."]
    ])
  })

  it("turns inline code into interpolation and keeps soft breaks", () => {
    const [line] = lines("You have `$.money` coins\nand `$.debt` debt.")
    expect(line?.text.template).toBe("You have {0} coins\nand {1} debt.")
    expect(line?.text.args.map((a) => a.code)).toEqual(["$.money", "$.debt"])
  })

  it("has stable ids, explicit ids and numbered repeats", () => {
    const read = lines("Hi.\n\nHi.\n\nHo. <!-- #ho -->\n\n**A**：Hi.")
    expect(read.map((l) => l.text.id)).toEqual([
      `t.md:${lineHash("\u0000Hi.")}`,
      `t.md:${lineHash("\u0000Hi.")}-2`,
      "t.md:ho",
      `t.md:${lineHash("A\u0000Hi.")}`
    ])
    expect(read[2]?.text.template).toBe("Ho.")
  })
})

describe("menus", () => {
  it("read items with targets, conditions, calls and inline content", () => {
    const { result, source } = fixture("ch1.md")
    expect(result.diagnostics).toEqual([])
    const parsed = parse(source, "ch1.md").story
    const menu = parsed.labels[0]?.body.find((s) => s._tag === "Menu")
    expect(menu?._tag === "Menu" && menu.items.map((item) => ({
      text: item.text.template,
      condition: item.condition?.code ?? null,
      then: item.then === null ? null : [item.then.kind, item.then.target],
      body: item.body.map((s) => s._tag === "Line" ? s.text.template : s._tag)
    }))).toEqual([
      { text: "借给她", condition: null, then: ["goto", "ch1.md#借作业"], body: [] },
      { text: "请她吃饭", condition: "$.money >= 100", then: ["goto", "ch1.md#约会"], body: [] },
      { text: "聊聊", condition: null, then: null, body: ["最近怎么样？"] },
      { text: "去 B", condition: null, then: ["call", "routes/b.md#start"], body: [] }
    ])
  })
})

describe("manifest", () => {
  it("lists labels, lines, jumps and assets with their places", () => {
    const { manifest } = fixture("ch1.md").result
    expect(manifest.title).toBe("第一章")
    expect(manifest.meta).toEqual({ cast: ["爱丽丝"], chapter: 1 })
    expect(manifest.labels.map((l) => [l.target, l.line])).toEqual([
      ["ch1.md#清晨", 10],
      ["ch1.md#借作业", 36],
      ["ch1.md#约会", 42],
      ["ch1.md#结尾", 46]
    ])
    expect(manifest.assets).toMatchObject([{ kind: "bg", url: "bg/classroom.png", path: "bg/classroom.png", line: 12 }])
    expect(manifest.jumps.map((j) => [j.from, j.kind, j.target])).toEqual([
      ["ch1.md#清晨", "goto", "ch1.md#借作业"],
      ["ch1.md#清晨", "goto", "ch1.md#约会"],
      ["ch1.md#清晨", "call", "routes/b.md#start"],
      ["ch1.md#清晨", "goto", "ch1.md#结尾"],
      ["ch1.md#借作业", "goto", "ch1.md#结尾"]
    ])
    expect(manifest.lines.filter((l) => l.kind === "choice").map((l) => l.text)).toEqual(["借给她", "请她吃饭", "聊聊", "去 B"])
    expect(manifest.lines.find((l) => l.id === "ch1.md:money")).toMatchObject({ speaker: { name: "爱丽丝", cast: true }, expr: "难过", kind: "say" })
  })
})
