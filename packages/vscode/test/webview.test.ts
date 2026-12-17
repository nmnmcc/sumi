/**
 * The flow panel's page in Chrome (VS Code's webviews are Chromium): every
 * jump is a curve from an edge of its label to an edge of where it goes,
 * whichever way the page runs; clicks are reported; updates redraw.
 */
import { NodeServices } from "@effect/platform-node"
import { assert, layer } from "@effect/vitest"
import { compile } from "@sumi/compiler"
import { Browser, type Page as BrowserPage } from "@sumi/browser-testing"
import { Effect, FileSystem, Layer, Path } from "effect"
import { bundle } from "../build.ts"
import * as Flow from "../src/flow/Flow.ts"
import * as Page from "../src/flow/Page.ts"

const options = { projectRoot: "/p", storyRoot: "story", gameModule: "src/game.ts", runtimeModule: "@sumi/core/story" }
const manifest = (fileKey: string, source: string) => compile({ fileName: `/p/story/${fileKey}`, source, options }).manifest
const flow = Flow.make([
  manifest("start.md", "# 开始\n\n[先去旁边](./side.md)\n\n## 一\n\n- [去二](#二)\n- [叫](./side.md#旁 \"call\")\n\n## 二\n\n[回](#一)\n\n[走丢](./gone.md)\n"),
  manifest("side.md", "## 旁\n\n话。\n\n[回去](./start.md#二)\n")
], "start.md")
const strings: Page.Strings = { title: "Flow", empty: "No stories.", jumps: "jumps to", calls: "calls" }
const nonce = "t3st"
/** What VS Code gives a webview, recording what the page posts. */
const vscodeApi = `<script nonce="${nonce}">window.posted = []; window.acquireVsCodeApi = () => ({ postMessage: (message) => posted.push(message) })</script>`

/** The page as the panel makes it, with the built script next to it. */
const pageFile = Effect.fnUntraced(function*(direction: "ltr" | "rtl") {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const dir = yield* fs.makeTempDirectoryScoped()
  const root = path.join(import.meta.dirname, "..")
  yield* Effect.promise(() => bundle(root))
  yield* fs.copyFile(path.join(root, "dist/flow.js"), path.join(dir, "flow.js"))
  const html = Page.page(flow, strings, { script: "flow.js", nonce, language: direction === "rtl" ? "ar" : "en", direction })
  yield* fs.writeFileString(path.join(dir, "index.html"), html.replace(`<script nonce="${nonce}" src=`, `${vscodeApi}<script nonce="${nonce}" src=`))
  return path.join(dir, "index.html")
})

/**
 * Each drawn curve: its class, its jump, and where it leaves and arrives: the
 * middle of the left or right side of the label, or of the column's outer
 * (right) side for a loop within a column.
 */
const curves = (page: BrowserPage, jumps: ReadonlyArray<Flow.Jump> = flow.jumps) =>
  page.evaluate(`(() => {
    const main = document.querySelector("main").getBoundingClientRect()
    const jumps = ${JSON.stringify(jumps)}
    const node = (target) => document.querySelector('[data-target="' + CSS.escape(target) + '"]')
    const near = (a, b) => Math.abs(a - b) < 1
    const side = (x, y, element) => {
      const r = element.getBoundingClientRect(), column = element.closest(".story").getBoundingClientRect()
      x += main.left
      return !near(y + main.top, r.top + r.height / 2) ? "off" : near(x, column.right) ? "outside" : near(x, r.left) ? "left" : near(x, r.right) ? "right" : "off"
    }
    return [...document.querySelectorAll("main svg > path")].map((path, i) => {
      const jump = jumps.filter((j) => node(j.from) && node(j.to))[i]
      const d = path.getAttribute("d")
      const [x1, y1] = d.match(/^M([\\d.-]+),([\\d.-]+)/).slice(1).map(Number)
      const [x2, y2] = d.match(/([\\d.-]+),([\\d.-]+)$/).slice(1).map(Number)
      return [path.getAttribute("class"), jump.from + " -> " + jump.to, side(x1, y1, node(jump.from)) + " -> " + side(x2, y2, node(jump.to))]
    })
  })()`)

/** Left to right: forward jumps leave on the right and arrive on the left, backward ones the other way. */
const leftToRight = [
  ["goto", "start.md -> side.md", "right -> left"],
  ["goto", "start.md#一 -> start.md#二", "outside -> outside"],
  ["call", "start.md#一 -> side.md#旁", "right -> left"],
  ["goto", "start.md#二 -> start.md#一", "outside -> outside"],
  ["goto", "side.md#旁 -> start.md#二", "left -> right"]
]
/** Right to left: the stories run the other way, so do the jumps between them. */
const rightToLeft = [
  ["goto", "start.md -> side.md", "left -> right"],
  ["goto", "start.md#一 -> start.md#二", "outside -> outside"],
  ["call", "start.md#一 -> side.md#旁", "left -> right"],
  ["goto", "start.md#二 -> start.md#一", "outside -> outside"],
  ["goto", "side.md#旁 -> start.md#二", "right -> left"]
]

layer(Layer.provideMerge(Browser.chrome({ languages: ["en-US"] }), NodeServices.layer), { timeout: 60_000, excludeTestServices: true })(
  "flow page",
  (it) => {
    it.effect("draws every jump whose ends are on the page, from edge to edge", () =>
      Effect.gen(function*() {
        const page = yield* (yield* Browser).page
        yield* page.goto(`file://${yield* pageFile("ltr")}`)
        yield* page.waitFor(`document.querySelectorAll("main svg > path").length > 0`)
        // The jump to a story that does not exist has nothing to point at.
        assert.deepStrictEqual(yield* curves(page), leftToRight)
        assert.deepStrictEqual((yield* page.console).filter((line) => line.startsWith("error")), [])
      }).pipe(Effect.scoped))

    it.effect("runs right to left in a right-to-left language, the curves still on their labels", () =>
      Effect.gen(function*() {
        const page = yield* (yield* Browser).page
        yield* page.goto(`file://${yield* pageFile("rtl")}`)
        yield* page.waitFor(`document.querySelectorAll("main svg > path").length > 0`)
        assert.deepStrictEqual(
          yield* page.evaluate(`(() => { const [a, b] = document.querySelectorAll(".story"); return a.getBoundingClientRect().left > b.getBoundingClientRect().left })()`),
          true
        )
        assert.deepStrictEqual(yield* curves(page), rightToLeft)
      }).pipe(Effect.scoped))

    it.effect("reports which label was clicked, and redraws what the panel sends", () =>
      Effect.gen(function*() {
        const page = yield* (yield* Browser).page
        yield* page.goto(`file://${yield* pageFile("ltr")}`)
        yield* page.waitFor(`document.querySelectorAll("main svg > path").length > 0`)
        yield* page.evaluate(`document.querySelector('[data-target="side.md#旁"]').click()`)
        yield* page.evaluate(`document.querySelector('[data-target="start.md"]').click()`)
        assert.deepStrictEqual(yield* page.evaluate(`posted`), [{ open: "side.md#旁" }, { open: "start.md" }])
        const solo = Flow.make([manifest("solo.md", "## a\n\n[b](#b)\n\n## b\n")], "solo.md")
        yield* page.evaluate(`window.postMessage(${JSON.stringify(Page.update(solo, strings))}, "*")`)
        yield* page.waitFor(`document.querySelectorAll(".story").length === 1`)
        assert.deepStrictEqual(yield* curves(page, solo.jumps), [["goto", "solo.md#a -> solo.md#b", "outside -> outside"]])
      }).pipe(Effect.scoped))
  }
)
