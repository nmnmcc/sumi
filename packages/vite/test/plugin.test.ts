/**
 * The plugin in real Vite: single-file builds opened from `file://` in real
 * Chrome and Firefox, the development transform, problems at Markdown
 * positions, and hot updates in a real browser.
 */
import { gunzipSync } from "node:zlib"
import { NodeServices } from "@effect/platform-node"
import { assert, describe, it, layer } from "@effect/vitest"
import { Browser } from "@sumi/browser-testing"
import { Effect, FileSystem, Layer, Path } from "effect"
import { build, createServer, parseSync, type Rolldown, type ViteDevServer } from "vite"
import * as Base63485 from "../src/domain/Base63485.ts"
import { sumi } from "../src/index.ts"

const fixture = new URL("./fixture", import.meta.url).pathname
const scratch = new URL("./.tmp", import.meta.url).pathname

/** A copy of the fixture game; inside this package, so that its imports resolve. */
const project = Effect.gen(function*() {
  const fs = yield* FileSystem.FileSystem
  yield* fs.makeDirectory(scratch, { recursive: true })
  const root = yield* fs.makeTempDirectoryScoped({ directory: scratch })
  yield* fs.copy(fixture, root)
  return root
})

const singleFile = (root: string, outDir?: string) =>
  Effect.promise(() =>
    build({
      root,
      configFile: false,
      logLevel: "silent",
      plugins: [sumi()],
      build: outDir === undefined ? { write: false } : { outDir, emptyOutDir: true }
    })
  ).pipe(Effect.map((result) => (result as Rolldown.RolldownOutput).output))

interface Part {
  readonly path: string
  readonly type: string
  readonly entry: boolean
  readonly bytes: Uint8Array
}

/** The parts of a game file, decoded: the inverse of the build, written out for the test. */
const partsOf = (html: string): ReadonlyArray<Part> =>
  [...html.matchAll(
    /<script type="application\/x-sumi" data-path="([^"]*)" data-type="([^"]*)" data-encoding="(gzip|identity)" data-size="(\d+)"( data-entry)?>([^<]*)<\/script>/g
  )].map(([, path, type, encoding, size, entry, data]) => {
    const bytes = Base63485.decode(data!, Number(size))
    return { path: path!, type: type!, entry: entry !== undefined, bytes: encoding === "gzip" ? gunzipSync(bytes) : bytes }
  })

const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes)

const utf16le = (html: string) => {
  const units = new Uint16Array(html.length)
  for (let i = 0; i < html.length; i++) units[i] = html.charCodeAt(i)
  return new Uint8Array(units.buffer)
}

describe("single-file build", () => {
  it.effect("makes one UTF-16 HTML file holding every file of the build", () =>
    Effect.gen(function*() {
      const fs = yield* FileSystem.FileSystem
      const root = yield* project
      const outputs = yield* singleFile(root)
      assert.deepStrictEqual(outputs.map((output) => output.fileName), ["index.html"])
      const [page] = outputs.filter((output) => output.type === "asset")
      assert(page !== undefined && typeof page.source !== "string")
      const bytes = page.source
      assert.deepStrictEqual([...bytes.subarray(0, 2)], [0xff, 0xfe])
      const html = new TextDecoder("utf-16le").decode(bytes)
      assert.include(html, `<html lang="zh-CN">`)
      assert.include(html, `<title>小镇 &amp; 雨</title>`)

      const parts = partsOf(html)
      assert.deepStrictEqual(parts.map((part) => [part.path.replace(/-[\w-]{8}\./, "-*."), part.type, part.entry]), [
        ["assets/index-*.js", "text/javascript", true],
        ["assets/room-*.png", "image/png", false],
        ["assets/style-*.css", "text/css", false]
      ])
      const [js, png, css] = parts
      assert.deepStrictEqual(png!.bytes, new Uint8Array(yield* fs.readFile(`${fixture}/story/bg/room.png`)))
      // Built code asks the boot script for asset URLs; stylesheets keep relative ones, which it rewrites.
      assert.include(text(js!.bytes).replace(/[`'"]/g, "\""), `globalThis.__sumiAsset("${png!.path}")`)
      assert.include(text(css!.bytes), `url(./${png!.path.slice("assets/".length)})`)
      // Hot updates are for development only.
      assert.notInclude(text(js!.bytes), "virtual:sumi/hot")
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)), { timeout: 30_000 })
})

/** Someone who reads Egyptian Arabic first, then English. */
const languages = ["ar-EG", "en"]

for (const [name, browser] of [["chrome", Browser.chrome({ languages })], ["firefox", Browser.firefox({ languages })]] as const) {
  layer(Layer.provideMerge(browser, NodeServices.layer), { timeout: 60_000, excludeTestServices: true })(name, (it) => {
    it.effect("runs the single file from file://: modules, pictures and stylesheets", () =>
      Effect.gen(function*() {
        const root = yield* project
        yield* singleFile(root, `${root}/dist`)
        const page = yield* (yield* Browser).page
        yield* page.goto(`file://${root}/dist/index.html`)
        yield* page.waitFor(`document.body.dataset.ready`)
        assert.deepStrictEqual(yield* page.evaluate(`({ ...document.body.dataset })`), {
          stories: "day2/hall.md,start.md",
          room: "3x2",
          background: `url("blob:`,
          ready: "true"
        })
        // Saves name a part by its path, which outlives the page's Blob URL for it.
        assert.deepStrictEqual(
          yield* page.evaluate(`(() => {
            const path = [...document.querySelectorAll("script[data-path]")].map((part) => part.dataset.path).find((p) => p.endsWith(".png"))
            const url = __sumiAsset(path)
            const names = __sumiAssetNames
            return [url.startsWith("blob:"), names.nameOf(url) === path, names.urlOf(path) === url, names.nameOf("https://example.org/a.png"), names.urlOf("bg/a.png")]
          })()`),
          [true, true, true, "https://example.org/a.png", "bg/a.png"]
        )
        assert.deepStrictEqual((yield* page.console).filter((line) => line.startsWith("error")), [])
      }).pipe(Effect.scoped))

    it.effect("says in the reader's language when a damaged file can't start, and why in the runtime's words", () =>
      Effect.gen(function*() {
        const fs = yield* FileSystem.FileSystem
        const root = yield* project
        yield* singleFile(root, `${root}/dist`)
        const file = `${root}/dist/index.html`
        // The BOM kept, as it is what tells the browser the file is UTF-16.
        const html = new TextDecoder("utf-16le", { ignoreBOM: true }).decode(yield* fs.readFile(file))
        assert.strictEqual(html.match(/ data-entry>/g)?.length, 1)
        yield* fs.writeFile(file, utf16le(html.replace(" data-entry>", ">")))
        const page = yield* (yield* Browser).page
        yield* page.goto(`file://${file}`)
        yield* page.waitFor(`document.body.firstElementChild`)
        assert.deepStrictEqual(
          yield* page.evaluate(`[...document.body.children].map((e) => [e.localName, e.lang, e.dir, e.textContent])`),
          [["p", "ar-SA", "rtl", "تعذّر تشغيل اللعبة."], ["pre", "en", "ltr", "the file has no entry module"]]
        )
      }).pipe(Effect.scoped))
  })
}

const devServer = (root: string) =>
  Effect.acquireRelease(
    Effect.promise(() =>
      createServer({
        root,
        configFile: false,
        logLevel: "silent",
        plugins: [sumi()],
        // Dependencies found while the page loads would reload it once; serve them as they are instead.
        optimizeDeps: { noDiscovery: true },
        server: { host: "127.0.0.1", port: 0 }
      })
    ),
    (server) => Effect.promise(() => server.close())
  )

const transformError = (server: ViteDevServer, url: string) =>
  Effect.flip(Effect.tryPromise({ try: () => server.transformRequest(url), catch: (error) => error as Error & { loc?: { line: number; column: number } } }))

describe("development", () => {
  it.effect("serves a story as JavaScript that accepts its own hot updates, mapped to the Markdown", () =>
    Effect.gen(function*() {
      const server = yield* devServer(yield* project)
      const result = yield* Effect.promise(() => server.transformRequest("/story/day2/hall.md"))
      assert.isNotNull(result)
      assert.deepStrictEqual(parseSync("hall.js", result!.code).errors, [])
      assert.include(result!.code, "import.meta.hot.accept(")
      assert.include(result!.code, "virtual:sumi/hot")
      assert.include(result!.code, `"#走廊"`)
      assert.isTrue((result!.map as { sources: Array<string> }).sources.some((source) => source.endsWith("hall.md")))
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)), { timeout: 30_000 })

  it.effect("reports every error of a story at its Markdown position, missing pictures included", () =>
    Effect.gen(function*() {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const root = yield* project
      yield* fs.writeFileString(path.join(root, "story/broken.md"), "## 坏\n\n![](bg/none.png)\n\n- 选项一\n- [选项二](#坏)\n")
      yield* fs.writeFileString(path.join(root, "story/typo.md"), "## 错\n\n文字。\n\n`$.visits = (`\n")
      const server = yield* devServer(root)

      const broken = yield* transformError(server, "/story/broken.md")
      assert.match(broken.message, /Picture file "story\/bg\/none\.png" does not exist\. \(sumi1011, 3:1\)/)
      assert.match(broken.message, /A menu item must start with a link: \[text\]\(#target\)\. \(sumi1005, 5:1\)/)
      assert.deepInclude(broken.loc, { line: 3, column: 0 })

      // TypeScript the story holds is parsed when it becomes JavaScript; the error is placed in the Markdown.
      const typo = yield* transformError(server, "/story/typo.md")
      assert.match(typo.message, /\(PARSE_ERROR, 5:\d+\)/)
      assert.strictEqual(typo.loc?.line, 5)
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)), { timeout: 30_000 })
})

layer(Layer.provideMerge(Browser.chrome({ languages }), NodeServices.layer), { timeout: 60_000, excludeTestServices: true })("hot updates", (it) => {
  it.effect("an edited story reaches `updates` without reloading the page", () =>
    Effect.gen(function*() {
      const fs = yield* FileSystem.FileSystem
      const root = yield* project
      const server = yield* devServer(root)
      yield* Effect.promise(() => server.listen())
      const page = yield* (yield* Browser).page
      yield* page.goto(server.resolvedUrls!.local[0]!)
      yield* page.waitFor(`document.body.dataset.ready`)
      const hall = `${root}/story/day2/hall.md`
      yield* fs.writeFileString(hall, `${yield* fs.readFileString(hall)}\n## 楼梯\n\n上楼。\n`)
      assert.strictEqual(yield* page.waitFor(`document.body.dataset.hall`), "走廊,楼梯")
      assert.strictEqual(yield* page.evaluate(`document.body.dataset.updates`), "1")
    }).pipe(Effect.scoped))
})
