/** The extension's pure parts: where play starts, the story flow, its page, and the translations of what it says. */
import { compile } from "@sumi/compiler"
import * as Fs from "node:fs"
import * as Path from "node:path"
import { describe, expect, it } from "vitest"
import * as Flow from "../src/flow/Flow.ts"
import * as Page from "../src/flow/Page.ts"
import { playAddress, targetAt } from "../src/play/Targets.ts"

const options = { projectRoot: "/p", storyRoot: "story", gameModule: "src/game.ts", runtimeModule: "@sumi/core/story" }
const manifest = (fileKey: string, source: string) => compile({ fileName: `/p/story/${fileKey}`, source, options }).manifest

const start = manifest(
  "start.md",
  "# 开始\n\n[先去旁边](./side.md)\n\n## 一\n\n- [去二](#二)\n- [叫](./side.md#旁 \"call\")\n\n## 二\n\n[回](#一)\n\n## 三\n\n[回](#一)\n"
)
const side = manifest("side.md", "## 旁\n\n话。\n\n[回去](./start.md#二)\n")
const lone = manifest("lone.md", "## 孤\n\n话。\n")

describe("play from here", () => {
  it("starts at the label the line is in, or at the start of the file above the first", () => {
    expect([0, 3, 4, 8, 9, 20].map((line) => targetAt(start, line))).toEqual([
      "start.md",
      "start.md",
      "start.md#一",
      "start.md#一",
      "start.md#二",
      "start.md#三"
    ])
  })

  it("asks the dev server for the game at the target, as @sumi/web reads it", () => {
    const address = playAddress(new URL("http://localhost:5173/"), "routes/a b.md#约会")
    expect(address.href).toBe("http://localhost:5173/?start=routes%2Fa+b.md%23%E7%BA%A6%E4%BC%9A")
    expect(new URLSearchParams(address.search).get("start")).toBe("routes/a b.md#约会")
  })
})

describe("story flow", () => {
  const flow = Flow.make([lone, side, start], "start.md#二")

  it("lists the stories in reading order from the given one, with their labels", () => {
    expect(flow.stories.map((story) => [story.fileKey, story.title, story.labels.map((label) => [label.name, label.line])])).toEqual([
      ["start.md", "开始", [["一", 4], ["二", 9], ["三", 13]]],
      ["side.md", null, [["旁", 0]]],
      ["lone.md", null, [["孤", 0]]]
    ])
  })

  it("has each jump once, from its label (or from the story, before the first)", () => {
    expect(flow.jumps).toEqual([
      { from: "start.md", to: "side.md", kind: "goto" },
      { from: "start.md#一", to: "start.md#二", kind: "goto" },
      { from: "start.md#一", to: "side.md#旁", kind: "call" },
      { from: "start.md#二", to: "start.md#一", kind: "goto" },
      { from: "start.md#三", to: "start.md#一", kind: "goto" },
      { from: "side.md#旁", to: "start.md#二", kind: "goto" }
    ])
  })

  it("locates what is clicked", () => {
    expect(Flow.locate(flow, "start.md#二")).toEqual({ fileKey: "start.md", line: 9 })
    expect(Flow.locate(flow, "side.md")).toEqual({ fileKey: "side.md", line: 0 })
    expect(Flow.locate(flow, "gone.md#x")).toBeUndefined()
  })
})

describe("flow page", () => {
  const strings: Page.Strings = { title: "Flow", empty: "No stories.", jumps: "jumps", calls: "calls" }

  it("escapes what the stories say, and allows only its own style and script", () => {
    const flow = Flow.make([manifest("</script>.md", "# T & U\n\n## a < b \"c\"\n\n[again](#a--b-c)\n")], "</script>.md")
    const html = Page.page(flow, strings, { script: "https://webview/flow.js", nonce: "n0nce", language: "ar", direction: "rtl" })
    expect(html).toContain(`<button type="button" data-target="&lt;/script&gt;.md" dir="auto">T &amp; U</button>`)
    expect(html).toContain(`data-target="&lt;/script&gt;.md#a--b-c" dir="auto">a &lt; b &quot;c&quot;</button>`)
    // The jumps' JSON cannot end its own script element.
    expect(html).toContain(`<script type="application/json" id="jumps">[{"from":"\\u003c/script>.md#a--b-c","to":"\\u003c/script>.md#a--b-c","kind":"goto"}]</script>`)
    expect(html).toContain(`content="default-src 'none'; style-src 'nonce-n0nce'; script-src 'nonce-n0nce';"`)
    expect(html).toContain(`<html lang="ar" dir="rtl">`)
    expect(Page.body(Flow.make([], "start.md"), strings)).toBe("<p>No stories.</p>")
  })
})

describe("translations", () => {
  const root = Path.join(import.meta.dirname, "..")
  const sources = (dir: string): ReadonlyArray<string> =>
    Fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
      entry.isDirectory() ? sources(Path.join(dir, entry.name)) : entry.name.endsWith(".ts") ? [Path.join(dir, entry.name)] : []
    )
  // Every message is a string literal in a `vscode.l10n.t` call, as VS Code's own tooling expects.
  const messages = new Set(sources(Path.join(root, "src")).flatMap((file) =>
    [...Fs.readFileSync(file, "utf8").matchAll(/vscode\.l10n\.t\(\s*("(?:[^"\\]|\\.)*")/g)].map((match) => JSON.parse(match[1]!) as string)
  ))
  const bundles = Fs.readdirSync(Path.join(root, "l10n"))
  const read = (file: string): Record<string, string> => JSON.parse(Fs.readFileSync(file, "utf8"))
  const placeholders = (text: string) => [...text.matchAll(/\{\d+\}/g)].map(([p]) => p).sort()

  it("cover the project's languages: VS Code's ids for them, English in the code", () => {
    expect(bundles.map((file) => file.replace(/^bundle\.l10n\.|\.json$/g, "")).sort()).toEqual(
      ["ar", "de", "es", "fr", "hi", "id", "ja", "ko", "pt-br", "ru", "th", "tr", "vi", "zh-cn", "zh-tw"]
    )
    expect(messages.size).toBeGreaterThan(10)
  })

  it.each(bundles)("%s translates every message, keeping its placeholders", (file) => {
    const bundle = read(Path.join(root, "l10n", file))
    expect(new Set(Object.keys(bundle))).toEqual(messages)
    for (const [message, translation] of Object.entries(bundle)) expect(placeholders(translation), message).toEqual(placeholders(message))
  })

  it("translate every string of the manifest", () => {
    const keys = [...JSON.stringify(read(Path.join(root, "package.json"))).matchAll(/"%([^%"]+)%"/g)].map(([, key]) => key).sort()
    const manifests = Fs.readdirSync(root).filter((file) => /^package\.nls(\.[a-z-]+)?\.json$/.test(file))
    expect(manifests).toHaveLength(16)
    for (const file of manifests) expect(Object.keys(read(Path.join(root, file))).sort(), file).toEqual([...new Set(keys)].sort())
  })
})
