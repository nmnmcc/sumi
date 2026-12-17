import { NodeServices } from "@effect/platform-node"
import { assert, layer } from "@effect/vitest"
import { Effect, FileSystem, Layer, Path } from "effect"
import { Browser } from "../src/index.ts"

const html = `<!DOCTYPE html><title>t</title><script>
console.log("hello", 1)
localStorage.setItem("n", String(Number(localStorage.getItem("n") ?? 0) + 1))
setTimeout(() => { document.title = "ready" }, 50)
</script>`

const languages = ["ar-SA", "ja", "pt-BR"]

for (const [name, browser] of [["chrome", Browser.chrome({ languages })], ["firefox", Browser.firefox({ languages })]] as const) {
  // The real clock: pages take real time.
  layer(Layer.provideMerge(browser, NodeServices.layer), { timeout: 60_000, excludeTestServices: true })(name, (it) => {
    it.effect("reads the languages it is given", () =>
      Effect.gen(function*() {
        const page = yield* (yield* Browser).page
        yield* page.goto("about:blank")
        assert.deepStrictEqual(yield* page.evaluate(`navigator.languages`), languages)
      }).pipe(Effect.scoped))

    it.effect("opens a file, evaluates, waits, records the console, and keeps storage across pages", () =>
      Effect.gen(function*() {
        const fs = yield* FileSystem.FileSystem
        const path = yield* Path.Path
        const file = path.join(yield* fs.makeTempDirectoryScoped(), "page.html")
        yield* fs.writeFileString(file, html)
        const url = `file://${file}`
        const first = yield* Effect.scoped(Effect.gen(function*() {
          const page = yield* (yield* Browser).page
          yield* page.goto(url)
          assert.strictEqual(yield* page.waitFor(`document.title === "ready" && document.title`), "ready")
          assert.deepStrictEqual(yield* page.evaluate(`({ a: [1, "二"], n: localStorage.getItem("n") })`), { a: [1, "二"], n: "1" })
          const failure = yield* Effect.flip(page.evaluate(`missing.name`))
          assert.match(failure.message, /missing/)
          return yield* page.console
        }))
        assert.include(first.join("\n"), "hello 1")
        const again = yield* Effect.scoped(Effect.flatMap((yield* Browser).page, (page) =>
          Effect.andThen(page.goto(url), page.evaluate(`localStorage.getItem("n")`))))
        assert.strictEqual(again, "2")
      }).pipe(Effect.scoped))
  })
}
