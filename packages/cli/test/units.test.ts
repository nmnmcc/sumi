/** The CLI's pure parts: what extraction keeps, reading order, choice input, positions of compiler problems. */
import { assert, describe, it } from "@effect/vitest"
import { readingOrder, type StoryManifest } from "@sumi/compiler"
import { DiagnosticCategory } from "typescript/async"
import { fromCompiler } from "../src/checking/Diagnostics.ts"
import { wholeNumber } from "../src/commands/play.ts"
import { extract, sources } from "../src/translation/Extraction.ts"

const manifest = (
  fileKey: string,
  lines: ReadonlyArray<{ id: string; text: string; speaker?: { name: string; cast: boolean } }>,
  jumps: ReadonlyArray<string> = []
): StoryManifest => ({
  fileKey,
  title: null,
  meta: {},
  labels: [],
  lines: lines.map((line) => ({
    id: line.id,
    label: "",
    kind: line.speaker === undefined ? "narrate" : "say",
    speaker: line.speaker ?? null,
    expr: null,
    text: line.text,
    start: 0,
    line: 0
  })),
  jumps: jumps.map((target) => ({ from: fileKey, target, kind: "goto", length: 0, start: 0, line: 0 })),
  assets: []
})

describe("extract", () => {
  const texts = [
    { id: "a", template: "One" },
    { id: "b", template: "Two, now" },
    { id: "c", template: "Three, now" },
    { id: "d", template: "Four" }
  ]

  it("keeps translations, refreshes untranslated sources and reports what changed", () => {
    const result = extract(texts, {
      a: { source: "One", text: "Eins" },
      b: { source: "Two", text: "Zwei" },
      c: { source: "Three", text: null },
      gone: { source: "Gone", text: "Weg" }
    })
    assert.deepStrictEqual(result.translation, {
      a: { source: "One", text: "Eins" },
      // Still the source that was translated: shown as written until checked.
      b: { source: "Two", text: "Zwei" },
      c: { source: "Three, now", text: null },
      d: { source: "Four", text: null }
    })
    assert.deepStrictEqual(Object.keys(result.translation), ["a", "b", "c", "d"])
    assert.deepStrictEqual(result.added, ["d"])
    assert.deepStrictEqual(result.changed, [{ id: "b", was: "Two", now: "Two, now" }])
    assert.deepStrictEqual(result.removed, [{ id: "gone", entry: { source: "Gone", text: "Weg" } }])
  })

  it("changes nothing in a translation that is up to date", () => {
    const first = extract(texts, {})
    const again = extract(texts, first.translation)
    assert.deepStrictEqual(again.translation, first.translation)
    assert.deepStrictEqual([again.added, again.changed, again.removed], [[], [], []])
  })
})

describe("sources", () => {
  it("lists the title, the cast, then the stories as a reader comes to them", () => {
    const stories = [
      manifest("aside.md", [{ id: "aside.md:1", text: "Never linked" }]),
      manifest("end.md", [{ id: "end.md:1", text: "The end" }]),
      manifest("middle.md", [{ id: "middle.md:1", text: "Middle" }], ["end.md#close", "#here"]),
      manifest("start.md", [
        { id: "start.md:1", text: "Hello", speaker: { name: "mira", cast: true } },
        { id: "start.md:2", text: "Who?", speaker: { name: "???", cast: false } },
        { id: "start.md:3", text: "Again?", speaker: { name: "???", cast: false } }
      ], ["middle.md", "start.md#later"])
    ]
    assert.deepStrictEqual(readingOrder("start.md#begin", stories).map((story) => story.fileKey), [
      "start.md",
      "middle.md",
      "end.md",
      "aside.md"
    ])
    assert.deepStrictEqual(
      sources({ title: "Game", cast: { mira: { name: "Mira" } }, start: "start.md" }, stories),
      [
        { id: "game:title", template: "Game" },
        { id: "cast:mira", template: "Mira" },
        { id: "start.md:1", template: "Hello" },
        { id: "speaker:???", template: "???" },
        { id: "start.md:2", template: "Who?" },
        { id: "start.md:3", template: "Again?" },
        { id: "middle.md:1", template: "Middle" },
        { id: "end.md:1", template: "The end" },
        { id: "aside.md:1", template: "Never linked" }
      ]
    )
  })
})

describe("wholeNumber", () => {
  it("reads the digits the choices are numbered in, and ASCII digits", () => {
    assert.strictEqual(wholeNumber("2", "en-US"), 2)
    assert.strictEqual(wholeNumber(" ١٢ ", "ar-SA"), 12)
    assert.strictEqual(wholeNumber("12", "ar-SA"), 12)
    assert.strictEqual(wholeNumber("२", "hi-IN-u-nu-deva"), 2)
    assert.strictEqual(wholeNumber("1a", "en-US"), null)
    assert.strictEqual(wholeNumber("", "en-US"), null)
    assert.strictEqual(wholeNumber("-1", "en-US"), null)
  })
})

describe("fromCompiler", () => {
  it("puts a problem at its line and UTF-16 column, over the lines it spans", () => {
    const source = "# Title\r\n\r\nFirst 🌊 line\r\n![bg](a.png)\r\nnext\r\n"
    const start = source.indexOf("![bg]")
    const diagnostic = fromCompiler("/p/story/a.md", source, {
      code: 1011,
      category: "error",
      messageText: "missing",
      start,
      length: source.indexOf("next") + 2 - start
    })
    assert.deepStrictEqual(diagnostic.startPosition, { line: 3, character: 0 })
    assert.deepStrictEqual(diagnostic.endPosition, { line: 4, character: 2 })
    assert.deepStrictEqual(diagnostic.sourceLines, [{ line: 3, text: "![bg](a.png)" }, { line: 4, text: "next" }])
    assert.strictEqual(diagnostic.category, DiagnosticCategory.Error)
    const wave = fromCompiler("/p/story/a.md", source, {
      code: 1009,
      category: "warning",
      messageText: "w",
      start: source.indexOf("line"),
      length: 4
    })
    assert.deepStrictEqual(wave.startPosition, { line: 2, character: "First 🌊 ".length })
    assert.strictEqual(wave.category, DiagnosticCategory.Warning)
  })
})
