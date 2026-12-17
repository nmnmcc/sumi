/**
 * The built game file in real Chrome and Firefox, opened from `file://` as
 * players open it (SPEC.md 8.3, 9.4): play, save, close the page, reopen and
 * load; a save exported from one browser loads in the other; and readers of
 * different languages each get the interface and the story they can read.
 */
import { NodeServices } from "@effect/platform-node"
import { assert, layer } from "@effect/vitest"
import { Browser, type Page } from "@sumi/browser-testing"
import { catalogs } from "@sumi/web"
import { Context, Effect, FileSystem, Layer } from "effect"
import { build } from "vite"

const root = new URL("..", import.meta.url).pathname
const scratch = new URL("./.tmp", import.meta.url).pathname

/** The game, built once into one HTML file for every test. */
class GameFile extends Context.Service<GameFile, { readonly url: string }>()("demo/test/GameFile") {
  static readonly layer = Layer.effect(
    GameFile,
    Effect.gen(function*() {
      const fs = yield* FileSystem.FileSystem
      yield* fs.makeDirectory(scratch, { recursive: true })
      const outDir = yield* fs.makeTempDirectoryScoped({ directory: scratch })
      yield* Effect.promise(() => build({ root, logLevel: "silent", build: { outDir, emptyOutDir: true } }))
      return GameFile.of({ url: `file://${outDir}/index.html` })
    })
  )
}

/**
 * What a player does, as functions installed in the page under `sumi`. It
 * runs in the browser: `toString()` of the compiled function is sent there.
 */
function player() {
  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
  const until = async <A>(find: () => A | null | undefined, what: string): Promise<A> => {
    for (let tries = 0; tries < 200; tries++) {
      const found = find()
      if (found !== null && found !== undefined) return found
      await sleep(50)
    }
    throw new Error(`Never found ${what}. The page says: ${document.body.innerText}`)
  }
  const buttons = (selector: string) => [...document.querySelectorAll<HTMLButtonElement>(selector)]
  const enabled = (selector: string, text: string) =>
    buttons(selector).find((button) => button.textContent?.trim() === text && !button.disabled)
  const line = () => document.querySelector(".sumi-line")

  Object.assign(globalThis, {
    sumi: {
      click: async (text: string) => (await until(() => enabled("button", text), `a button "${text}"`)).click(),
      choose: async (text: string) => (await until(() => enabled(".sumi-choice", text), `the choice "${text}"`)).click(),
      /** Clicks the scene until a menu is shown, and returns its choices: text, and whether it can be chosen. */
      advanceToChoices: async () => {
        for (let clicks = 0; clicks < 60 && buttons(".sumi-choice").length === 0; clicks++) {
          document.querySelector<HTMLElement>(".sumi-scene")?.click()
          await sleep(120)
        }
        return buttons(".sumi-choice").map((button) => [button.textContent?.trim(), !button.disabled])
      },
      line: () => {
        const shown = line()
        return shown === null ? null : { text: shown.textContent, lang: shown.getAttribute("lang"), dir: shown.getAttribute("dir") }
      },
      /** Clicks the scene, line by line, until `text` is shown. */
      advanceTo: async (text: string) => {
        for (let clicks = 0; clicks < 60; clicks++) {
          if (line()?.textContent === text) return text
          document.querySelector<HTMLElement>(".sumi-scene")?.click()
          await sleep(120)
        }
        throw new Error(`Never reached "${text}"; the line is "${line()?.textContent}".`)
      },
      /** Clicks the scene until the next line is shown: the first click may only finish the typewriter. */
      next: async () => {
        const before = line()?.textContent
        for (let clicks = 0; clicks < 10; clicks++) {
          document.querySelector<HTMLElement>(".sumi-scene")?.click()
          await sleep(120)
          if (line()?.textContent !== before) return true
        }
        throw new Error(`The line stayed "${before}".`)
      },
      /** Once every picture on screen has loaded or failed: each as its alt text (the background's is empty), and whether it loaded. */
      pictures: () =>
        until(() => {
          const shown = [...document.querySelectorAll("img")]
          return shown.length > 0 && shown.every((img) => img.complete) ? shown : null
        }, "pictures").then((shown) => shown.map((img) => [img.alt, img.naturalWidth > 0])),
      /** Clicks the scene until the game has ended. */
      advanceToEnd: async () => {
        for (let clicks = 0; clicks < 60; clicks++) {
          if (document.querySelector(".sumi-ended") !== null) return true
          document.querySelector<HTMLElement>(".sumi-scene")?.click()
          await sleep(120)
        }
        throw new Error(`Never ended; the line is "${line()?.textContent}".`)
      },
      slot: async (n: number) =>
        (await until(() => {
          const slot = buttons(".sumi-slot")[n - 1]
          return slot !== undefined && !slot.disabled ? slot : null
        }, `slot ${n} to be enabled`)).click(),
      slotEnabled: (n: number) => buttons(".sumi-slot")[n - 1]?.disabled === false,
      status: (text: string) =>
        until(() => document.querySelector(".sumi-saves [role=status]")?.textContent === text || null, `status "${text}"`),
      /** Clicks the export button and returns the file the page offers to download. */
      exportSaves: async (label: string) => {
        const click = HTMLAnchorElement.prototype.click
        const file = new Promise<{ name: string; text: string }>((resolve) => {
          HTMLAnchorElement.prototype.click = function(this: HTMLAnchorElement) {
            if (this.download === "") return click.call(this)
            resolve(fetch(this.href).then((response) => response.text()).then((text) => ({ name: this.download, text })))
          }
        })
        try {
          ;(await until(() => enabled("button", label), `a button "${label}"`)).click()
          return await file
        } finally {
          HTMLAnchorElement.prototype.click = click
        }
      },
      /** Chooses `file` in the import field, as the file picker would. */
      importSaves: (file: { name: string; text: string }) => {
        const input = document.querySelector<HTMLInputElement>(".sumi-saves input[type=file]")!
        const chosen = new DataTransfer()
        chosen.items.add(new File([file.text], file.name, { type: "application/json" }))
        input.files = chosen.files
        input.dispatchEvent(new Event("change", { bubbles: true }))
        return true
      }
    }
  })
  return true
}

/** A new tab on the game file, with `sumi` installed; closed with the scope. */
const open = Effect.gen(function*() {
  const page = yield* (yield* Browser).page
  yield* page.goto((yield* GameFile).url)
  yield* page.waitFor(`document.querySelector(".sumi-title button")`)
  yield* page.evaluate(`(${player.toString()})()`)
  return page
})

const call = (page: Page, method: string, ...args: ReadonlyArray<unknown>) =>
  page.evaluate(`sumi.${method}(${args.map((arg) => JSON.stringify(arg)).join(", ")})`)

const noErrors = (page: Page) =>
  Effect.map(page.console, (lines) => assert.deepStrictEqual(lines.filter((line) => line.startsWith("error")), []))

const browsers = {
  chrome: (languages: ReadonlyArray<string>) => Browser.chrome({ languages }),
  firefox: (languages: ReadonlyArray<string>) => Browser.firefox({ languages })
}

/** Where the saves are made: back on the platform, whose picture comes from the save, not from the story replayed. */
const lostTicket = "我的票……好像弄丢了。"

/** The line and the pictures on screen once a save has loaded. */
const loaded = (page: Page) =>
  Effect.gen(function*() {
    // Replay ends at the save's last input: what follows it runs live, so the line before may show for a moment.
    assert.deepStrictEqual(yield* page.waitFor(`sumi.line()?.text === ${JSON.stringify(lostTicket)} && sumi.line()`), {
      text: lostTicket,
      lang: "zh-Hans",
      dir: "ltr"
    })
    assert.deepStrictEqual(yield* call(page, "pictures"), [["", true], ["阿遥", true]])
  })

/** Plays by the waiting room to the platform, saves, closes the tab; in a new tab loads, exports the saves, plays to the end. */
const playSaveLoadExport = Effect.gen(function*() {
  const m = yield* Effect.promise(catalogs["zh-Hans"])

  yield* Effect.scoped(Effect.gen(function*() {
    const page = yield* open
    assert.deepStrictEqual(yield* page.evaluate(`[document.title, document.documentElement.lang]`), ["末班车", "zh-Hans"])
    yield* call(page, "click", m.start)
    assert.deepStrictEqual(yield* page.waitFor(`sumi.line()`), { text: "山里的小站，只剩一盏灯还亮着。", lang: "zh-Hans", dir: "ltr" })
    yield* call(page, "advanceTo", "她的伞在滴水，她却好像一点也不在意。")
    assert.deepStrictEqual(yield* call(page, "advanceToChoices"), [["和她聊聊", true], ["问问站长车会不会晚点", true], ["去候车室避雨", true]])
    yield* call(page, "choose", "去候车室避雨")
    yield* call(page, "advanceTo", "是一枚硬币。现在口袋里有 4 枚了。")
    yield* call(page, "advanceTo", lostTicket)
    yield* call(page, "click", m.save)
    yield* call(page, "slot", 1)
    yield* call(page, "status", m.saved.replace("{slot}", "1"))
    yield* noErrors(page)
  }))

  return yield* Effect.scoped(Effect.gen(function*() {
    const page = yield* open
    yield* call(page, "click", m.load)
    yield* call(page, "slot", 1)
    yield* loaded(page)
    yield* call(page, "click", m.save)
    const file = yield* call(page, "exportSaves", m.exportSaves)
    yield* call(page, "click", m.close)

    assert.deepStrictEqual(yield* call(page, "advanceToChoices"), [["替她也买一张票", true], ["陪她等雨停", false], ["一个人上车", true]])
    yield* call(page, "choose", "替她也买一张票")
    yield* call(page, "advanceTo", "窗外，雨停了。")
    assert.strictEqual(yield* call(page, "advanceToEnd"), true)
    yield* noErrors(page)
    return file as { name: string; text: string }
  }))
})

/** In a browser that has never seen the game, imports `file` and loads its save. */
const importAndLoad = (file: { name: string; text: string }) =>
  Effect.scoped(Effect.gen(function*() {
    const m = yield* Effect.promise(catalogs["zh-Hans"])
    const page = yield* open
    yield* call(page, "click", m.load)
    yield* page.waitFor(`document.querySelector(".sumi-slot")`)
    assert.strictEqual(yield* call(page, "slotEnabled", 1), false)
    yield* call(page, "importSaves", file)
    yield* call(page, "slot", 1)
    yield* loaded(page)
    yield* noErrors(page)
  }))

/** The title screen and the first two lines, as a reader of `languages` sees them. */
const firstLines = Effect.scoped(Effect.gen(function*() {
  const page = yield* open
  const document = yield* page.evaluate(
    `[document.title, document.documentElement.lang, document.documentElement.dir, document.querySelector(".sumi-title button").textContent]`
  )
  yield* page.evaluate(`document.querySelector(".sumi-title button").click()`)
  const first = yield* page.waitFor(`sumi.line()`)
  yield* call(page, "next")
  const second = yield* call(page, "line")
  yield* noErrors(page)
  return { document, first, second }
}))

layer(Layer.provideMerge(GameFile.layer, NodeServices.layer), { timeout: 120_000, excludeTestServices: true })("demo", (it) => {
  for (const [from, to] of [["chrome", "firefox"], ["firefox", "chrome"]] as const) {
    it.effect(`${from}: plays, saves, loads after the page is closed; ${to} loads the exported save`, () =>
      Effect.gen(function*() {
        const file = yield* playSaveLoadExport.pipe(Effect.provide(browsers[from](["zh-CN"])))
        assert.strictEqual(file.name, "last-train.sumisave.json")
        yield* importAndLoad(file).pipe(Effect.provide(browsers[to](["zh-CN"])))
      }), { timeout: 120_000 })
  }

  for (const name of ["chrome", "firefox"] as const) {
    it.effect(`${name}: each reader gets the interface and the story in a language they read`, () =>
      Effect.gen(function*() {
        const ja = yield* Effect.promise(catalogs.ja)
        assert.deepStrictEqual(yield* firstLines.pipe(Effect.provide(browsers[name](["ja-JP"]))), {
          document: ["終電", "ja", "ltr", ja.start],
          first: { text: "山あいの小さな駅。明かりはもう、ひとつしか灯っていない。", lang: "ja", dir: "ltr" },
          second: { text: "ひどい雨だ。ポケットには硬貨が3枚。切符は一枚で硬貨二枚。", lang: "ja", dir: "ltr" }
        })

        // Egyptian Arabic reads the Saudi Arabic translation, right to left, in Arabic-Indic digits.
        const ar = yield* Effect.promise(catalogs["ar-SA"])
        assert.deepStrictEqual(yield* firstLines.pipe(Effect.provide(browsers[name](["ar-EG", "en"]))), {
          document: ["القطار الأخير", "ar-SA", "rtl", ar.start],
          first: { text: "محطة صغيرة في الجبال، لم يبقَ فيها مضاءً إلا مصباح واحد.", lang: "ar-SA", dir: "rtl" },
          second: { text: "المطر غزير. في جيبك ٣ قطع نقدية، وثمن التذكرة قطعتان.", lang: "ar-SA", dir: "rtl" }
        })

        // No French translation: the interface in French, the story as written.
        const fr = yield* Effect.promise(catalogs["fr-FR"])
        assert.deepStrictEqual(yield* firstLines.pipe(Effect.provide(browsers[name](["fr-FR"]))), {
          document: ["末班车", "fr-FR", "ltr", fr.start],
          first: { text: "山里的小站，只剩一盏灯还亮着。", lang: "zh-Hans", dir: "ltr" },
          second: { text: "雨下得很大。口袋里有 3 枚硬币，一张票要两枚。", lang: "zh-Hans", dir: "ltr" }
        })
      }), { timeout: 120_000 })
  }
})
