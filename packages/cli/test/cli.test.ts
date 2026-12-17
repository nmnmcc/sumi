/**
 * `sumi` as people run it: `node src/bin.ts` in a copy of the fixture game,
 * with real TypeScript and Node loading the stories.
 */
import { NodeServices } from "@effect/platform-node"
import { assert, describe, layer } from "@effect/vitest"
import { Effect, FileSystem, Path, Stream } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"

const bin = new URL("../src/bin.ts", import.meta.url).pathname
const fixture = new URL("./fixtures/lighthouse", import.meta.url).pathname
const scratch = new URL("./.tmp", import.meta.url).pathname

/** A copy of the fixture game, as deep in this package as the fixture, so that its tsconfig and imports resolve. */
const project = Effect.gen(function*() {
  const fs = yield* FileSystem.FileSystem
  yield* fs.makeDirectory(scratch, { recursive: true })
  const root = yield* fs.makeTempDirectoryScoped({ directory: scratch })
  yield* fs.copy(fixture, root)
  return root
})

/** Runs `sumi args` in `cwd`, typing `input`, with output not to a terminal. */
const sumi = (cwd: string, args: ReadonlyArray<string>, input = "") =>
  Effect.gen(function*() {
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
    const child = yield* spawner.spawn(ChildProcess.make("node", [bin, ...args], {
      cwd,
      stdin: { stream: Stream.encodeText(Stream.make(input)) }
    }))
    const [stdout, stderr, exitCode] = yield* Effect.all([
      Stream.mkString(Stream.decodeText(child.stdout)),
      Stream.mkString(Stream.decodeText(child.stderr)),
      child.exitCode
    ], { concurrency: "unbounded" })
    return { stdout, stderr, exitCode: Number(exitCode) }
  }).pipe(Effect.scoped)

const edit = Effect.fn(function*(file: string, change: (text: string) => string) {
  const fs = yield* FileSystem.FileSystem
  yield* fs.writeFileString(file, change(yield* fs.readFileString(file)))
})

const readJson = Effect.fn(function*(file: string) {
  const fs = yield* FileSystem.FileSystem
  return JSON.parse(yield* fs.readFileString(file)) as Record<string, { source: string; text: string | null }>
})

layer(NodeServices.layer, { timeout: "120 seconds" })("sumi", (it) => {
  describe("check", () => {
    it.effect("passes a project without problems", () =>
      Effect.gen(function*() {
        const run = yield* sumi(fixture, ["check"])
        assert.deepStrictEqual([run.exitCode, run.stdout, run.stderr], [0, "No problems.\n", ""])
      }))

    it.effect("reports TypeScript's errors in stories and code, and what only the compiler sees, at Markdown positions", () =>
      Effect.gen(function*() {
        const path = yield* Path.Path
        const root = yield* project
        yield* edit(path.join(root, "story/dark.md"), (text) =>
          `${text}\n\`$.lamp = 3\`\n\n![bg](missing.png)\n\n- [Nowhere](#nowhere)\n\n# Second title\n`)
        yield* edit(path.join(root, "src/game.ts"), (text) => text.replace("coins: 1200", `coins: "many"`))

        const run = yield* sumi(root, ["check", "-p", path.join(root, "tsconfig.json")])
        assert.strictEqual(run.exitCode, 1)
        const problems = run.stdout.split("\n").filter((line) => /^\S+\(\d+,\d+\): /.test(line))
        assert.deepStrictEqual(problems.map((line) => line.replace(/: (error|warning) (\w+):.*/, " $1 $2")), [
          "src/game.ts(9,27) error TS2769",
          "story/dark.md(11,2) error TS2322",
          "story/dark.md(13,1) error sumi1011",
          "story/dark.md(15,13) error TS2305",
          "story/dark.md(17,1) warning sumi1009"
        ])
        assert.include(run.stderr, "Found 4 errors and 1 warning.")
      }))

    it.effect("shows the source under each problem when asked", () =>
      Effect.gen(function*() {
        const path = yield* Path.Path
        const root = yield* project
        yield* edit(path.join(root, "story/dark.md"), (text) => `${text}\n![bg](missing.png)\n`)
        const run = yield* sumi(root, ["check", "--pretty"])
        assert.strictEqual(run.exitCode, 1)
        // `tsc --pretty`: the line, then a squiggle under the span.
        assert.include(run.stdout.replace(/\x1b\[\d+m/g, ""), "11 ![bg](missing.png)\n   ~~~~~~~~~~~~~~~~~~")
      }))

    it.effect("says when there is no project", () =>
      Effect.gen(function*() {
        const run = yield* sumi(fixture, ["check", "-p", "nowhere/tsconfig.json"])
        assert.strictEqual(run.exitCode, 1)
        assert.match(run.stderr, /nowhere\/tsconfig\.json/)
      }))
  })

  describe("explore", () => {
    it.effect("reports endings and labels never reached", () =>
      Effect.gen(function*() {
        const run = yield* sumi(fixture, ["explore"])
        assert.strictEqual(run.exitCode, 0)
        assert.strictEqual(run.stdout, "Endings reached: 2\nLabels reached: 3 of 4\n  not reached: dark.md#dawn\n")
      }))

    it.effect("fails with the choices that lead to a failure", () =>
      Effect.gen(function*() {
        const path = yield* Path.Path
        const root = yield* project
        yield* edit(path.join(root, "story/dark.md"), (text) =>
          text.replace("The sea goes black.", "The sea goes black.\n\n`$.coins = JSON.parse(\"{\")`"))
        const run = yield* sumi(root, ["explore"])
        assert.strictEqual(run.exitCode, 1)
        assert.match(run.stdout, /^Failed after choices \[1\]: .*JSON/m)
        assert.include(run.stderr, "1 path failed.")
      }))
  })

  describe("i18n extract", () => {
    it.effect("writes every text in reading order, then keeps translations through edits", () =>
      Effect.gen(function*() {
        const path = yield* Path.Path
        const root = yield* project
        const file = path.join(root, "locales/ja/story.json")

        const first = yield* sumi(root, ["i18n", "extract", "--locale", "ja"])
        assert.deepStrictEqual([first.exitCode, first.stdout], [0, "locales/ja/story.json: 0 of 12 texts translated.\nNew: 12\n"])
        const written = yield* readJson(file)
        assert.deepStrictEqual(Object.keys(written).map((id) => id.replace(/^([^:]+\.md):[0-9a-z]+$/, "$1")), [
          "game:title",
          "cast:mira",
          ...Array(4).fill("start.md"),
          "start.md",
          "speaker:???",
          "start.md",
          "start.md",
          "dark.md",
          "dark.md"
        ])
        const id = (source: string) => Object.entries(written).find(([, entry]) => entry.source === source)![0]
        assert.deepStrictEqual(written[id("Only the keeper. You have {0} coins.")], {
          source: "Only the keeper. You have {0} coins.",
          text: null
        })

        // Pinned ids stay with their lines through edits.
        assert.strictEqual((yield* sumi(root, ["ids", "pin"])).exitCode, 0)
        const light = id("Light it")
        const wind = id("The wind is up.")
        const who = id("Who is there?")
        yield* edit(file, (text) => {
          const translation = JSON.parse(text)
          translation[light].text = "灯す"
          translation[wind].text = "風が出てきた。"
          translation[who].text = "誰？"
          return JSON.stringify(translation)
        })
        yield* edit(path.join(root, "story/start.md"), (text) =>
          text.replace("Light it", "Light the lamp").replace(/\*\*\?\?\?\*\*: Who is there\?.*\n/, ""))

        const again = yield* sumi(root, ["i18n", "extract", "-l", "ja"])
        assert.strictEqual(again.exitCode, 0)
        assert.strictEqual(
          again.stdout,
          [
            "locales/ja/story.json: 2 of 10 texts translated.",
            `Changed since translated, shown as written until checked: ${light}`,
            "  was: Light it",
            "  now: Light the lamp",
            "No longer in the game, left out: speaker:???",
            "  was: ???",
            `No longer in the game, left out: ${who}`,
            "  was: Who is there?",
            "  translated: 誰？",
            "A line whose id is not pinned gets a new one when it is edited: `sumi ids pin` keeps them.",
            ""
          ].join("\n")
        )
        const updated = yield* readJson(file)
        assert.deepStrictEqual(updated[light], { source: "Light it", text: "灯す" })
        assert.deepStrictEqual(updated[wind], { source: "The wind is up.", text: "風が出てきた。" })
      }))

    it.effect("takes a locale in any case, and refuses one that isn't a tag or is the game's own", () =>
      Effect.gen(function*() {
        const path = yield* Path.Path
        const fs = yield* FileSystem.FileSystem
        const root = yield* project
        assert.strictEqual((yield* sumi(root, ["i18n", "extract", "-l", "pt-br"])).exitCode, 0)
        assert.isTrue(yield* fs.exists(path.join(root, "locales/pt-BR/story.json")))

        const own = yield* sumi(root, ["i18n", "extract", "-l", "en-us"])
        assert.strictEqual(own.exitCode, 1)
        assert.include(own.stderr, "The game is written in en-US")
        const invalid = yield* sumi(root, ["i18n", "extract", "-l", "en_US!"])
        assert.strictEqual(invalid.exitCode, 1)
        assert.include(invalid.stderr, `"en_US!" is not a BCP 47 language tag.`)
      }))

    it.effect("leaves a file that is not a translation as it is", () =>
      Effect.gen(function*() {
        const path = yield* Path.Path
        const fs = yield* FileSystem.FileSystem
        const root = yield* project
        const file = path.join(root, "locales/ja/story.json")
        yield* fs.makeDirectory(path.dirname(file), { recursive: true })
        yield* fs.writeFileString(file, `{ "game:title": "灯台" }`)
        const run = yield* sumi(root, ["i18n", "extract", "-l", "ja"])
        assert.strictEqual(run.exitCode, 1)
        assert.include(run.stderr, "is not a translation, so it was left as it is")
        assert.strictEqual(yield* fs.readFileString(file), `{ "game:title": "灯台" }`)
      }))
  })

  describe("ids pin", () => {
    it.effect("writes each line's id into its story once, and the project still checks", () =>
      Effect.gen(function*() {
        const path = yield* Path.Path
        const fs = yield* FileSystem.FileSystem
        const root = yield* project
        const before = (yield* sumi(root, ["i18n", "extract", "-l", "ja"]), yield* readJson(path.join(root, "locales/ja/story.json")))

        const run = yield* sumi(root, ["ids", "pin"])
        assert.deepStrictEqual([run.exitCode, run.stdout], [0, "Pinned 9 line ids in 2 files.\n"])
        const start = yield* fs.readFileString(path.join(root, "story/start.md"))
        const wind = Object.keys(before).find((id) => before[id]!.source === "The wind is up.")!
        assert.include(start, `The wind is up.<!-- #${wind.slice("start.md:".length)} -->`)

        assert.strictEqual((yield* sumi(root, ["ids", "pin"])).stdout, "Every line id is pinned already.\n")
        assert.strictEqual((yield* sumi(root, ["check"])).stdout, "No problems.\n")
        // The same ids as before pinning.
        yield* sumi(root, ["i18n", "extract", "-l", "ja"])
        assert.deepStrictEqual(yield* readJson(path.join(root, "locales/ja/story.json")), before)
      }))
  })

  describe("play", () => {
    it.effect("prints each line and the choices, and answers to the keys", () =>
      Effect.gen(function*() {
        const run = yield* sumi(fixture, ["play"], "\n\n9\n1\nb\n1\n\n\n\n")
        assert.strictEqual(run.exitCode, 0)
        assert.strictEqual(
          run.stdout.replaceAll("› ", ""),
          [
            "The Lighthouse",
            "Enter: go on · a number: choose · b: back · q: quit",
            "",
            "The wind is up.",
            "Mira: Shall we light the lamp?",
            "  1. Light it",
            "  2. Leave it dark",
            // 9 is no choice.
            "Enter: go on · a number: choose · b: back · q: quit",
            "  1. Light it",
            "  2. Leave it dark",
            "The lamp burns over the water.",
            // Back to the menu, under its line again; then the same way.
            "Mira: Shall we light the lamp?",
            "  1. Light it",
            "  2. Leave it dark",
            "The lamp burns over the water.",
            "???: Who is there?",
            "Mira: Only the keeper. You have 1,200 coins.",
            "(The end)",
            ""
          ].join("\n")
        )
      }))

    it.effect("plays in a translation, numbering choices in its digits", () =>
      Effect.gen(function*() {
        const path = yield* Path.Path
        const root = yield* project
        yield* sumi(root, ["i18n", "extract", "-l", "ar-SA"])
        yield* edit(path.join(root, "locales/ar-SA/story.json"), (text) => {
          const translation = JSON.parse(text) as Record<string, { source: string; text: string | null }>
          const named = { "The Lighthouse": "المنارة", "Mira": "ميرا", "Leave it dark": "اتركها مظلمة", "The sea goes black.": "اسودّ البحر." }
          for (const entry of Object.values(translation)) entry.text = named[entry.source as keyof typeof named] ?? null
          return JSON.stringify(translation)
        })
        const run = yield* sumi(root, ["play", "--locale", "ar-sa"], "\n\n٢\n\n")
        assert.strictEqual(run.exitCode, 0)
        assert.deepStrictEqual(run.stdout.replaceAll("› ", "").split("\n").slice(0, 1), ["المنارة"])
        assert.include(run.stdout, "ميرا: Shall we light the lamp?\n›   ١. Light it\n  ٢. اتركها مظلمة\n› اسودّ البحر.\n› (The end)\n")
      }))

    it.effect("starts at a label, stops when input ends, and fails where the story fails", () =>
      Effect.gen(function*() {
        const dawn = yield* sumi(fixture, ["play", "--from", "dark.md#dawn"], "\n")
        assert.strictEqual(dawn.exitCode, 0)
        assert.include(dawn.stdout, "Morning comes.\n› (The end)\n")

        const ended = yield* sumi(fixture, ["play"], "\n")
        assert.deepStrictEqual([ended.exitCode, ended.stdout.endsWith("Mira: Shall we light the lamp?\n› \n")], [0, true])

        const nowhere = yield* sumi(fixture, ["play", "--from", "dark.md#nowhere"])
        assert.strictEqual(nowhere.exitCode, 1)
        assert.include(nowhere.stderr, `The story failed: dark.md#nowhere: No label answers to "dark.md#nowhere".`)

        const untranslated = yield* sumi(fixture, ["play", "-l", "ko"])
        assert.strictEqual(untranslated.exitCode, 1)
        assert.include(untranslated.stderr, "There is no locales/ko/story.json: `sumi i18n extract --locale ko` writes it.")
      }))
  })
})
