/**
 * `@sumi/compiler/project` against real tsconfigs, read by TypeScript's own
 * API (the bundled `tsc` binary).
 */
import { NodeServices } from "@effect/platform-node"
import { assert, describe, it } from "@effect/vitest"
import { Effect, FileSystem, Path } from "effect"
import { Codes, type Diagnostic } from "../src/domain/Diagnostic.ts"
import { Project } from "../src/project/Project.ts"

const write = Effect.fnUntraced(function*(root: string, files: Readonly<Record<string, string>>) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  for (const [name, content] of Object.entries(files)) {
    yield* fs.makeDirectory(path.dirname(path.join(root, name)), { recursive: true })
    yield* fs.writeFileString(path.join(root, name), content)
  }
})

/** A temporary project with these files; yields its directory. */
const scratch = (files: Readonly<Record<string, string>>) =>
  Effect.gen(function*() {
    const root = yield* (yield* FileSystem.FileSystem).makeTempDirectoryScoped()
    yield* write(root, files)
    return root
  })

const open = (root: string, tsconfig = "game/tsconfig.json") =>
  Effect.provide(Effect.service(Project), Project.layer({ cwd: root, tsconfig }))

const mapper = (options: unknown) => JSON.stringify({ contentMappers: [{ package: "@sumi/content-mapper", options }] })

describe("Project", () => {
  it.effect("reads the options from a contentMappers entry inherited through extends", () =>
    Effect.gen(function*() {
      const root = yield* scratch({
        "base.json": mapper({ storyRoot: "scenes", gameModule: "lib/game.ts" }),
        "game/tsconfig.json": JSON.stringify({ extends: "../base.json", include: ["lib", "scenes"] })
      })
      const project = yield* open(root)
      const path = yield* Path.Path
      assert.strictEqual(project.tsconfig, path.join(root, "game/tsconfig.json"))
      assert.deepStrictEqual(project.options, {
        projectRoot: path.join(root, "game"),
        storyRoot: "scenes",
        gameModule: "lib/game.ts",
        runtimeModule: "@sumi/core/story"
      })
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)))

  it.effect("lists the stories under the story root, and compiles them", () =>
    Effect.gen(function*() {
      const root = yield* scratch({
        "game/tsconfig.json": mapper({}),
        "game/story/b.md": "## b\n\nB.\n",
        "game/story/routes/a.md": "## a\n\n[去 b](../b.md#b)\n",
        "game/story/notes.txt": "not a story",
        "game/README.md": "# outside the story root"
      })
      const project = yield* open(root)
      const path = yield* Path.Path
      const stories = yield* project.stories
      assert.deepStrictEqual(stories, [path.join(root, "game/story/b.md"), path.join(root, "game/story/routes/a.md")])
      const compiled = yield* project.compile(stories[1]!)
      assert.strictEqual(compiled.manifest.fileKey, "routes/a.md")
      assert.deepStrictEqual(compiled.manifest.jumps.map((jump) => jump.target), ["b.md#b"])
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)))

  it.effect("reports pictures whose file does not exist, in the file or in the given source", () =>
    Effect.gen(function*() {
      const story = "## 教室\n\n![](../bg/classroom.png)\n\n![](../bg/gone.png \"cg\")\n\n![](https://example.com/x.png)\n"
      const root = yield* scratch({
        "game/tsconfig.json": mapper({}),
        "game/story/bg/classroom.png": "",
        "game/story/day1/a.md": story
      })
      const project = yield* open(root)
      const path = yield* Path.Path
      const fileName = path.join(root, "game/story/day1/a.md")
      const missing = (source: string, picture: string, file: string): Diagnostic => ({
        code: Codes.PictureNotFound,
        category: "error",
        messageText: `Picture file "${file}" does not exist.`,
        start: source.indexOf(picture),
        length: picture.length
      })
      assert.deepStrictEqual((yield* project.compile(fileName)).diagnostics, [
        missing(story, "![](../bg/gone.png \"cg\")", "story/bg/gone.png")
      ])
      // Relative to the story's own directory, `day1/`.
      const edited = story.replace("](../bg/classroom.png)", "](bg/classroom.png)")
      assert.deepStrictEqual((yield* project.compile(fileName, edited)).diagnostics, [
        missing(edited, "![](bg/classroom.png)", "story/day1/bg/classroom.png"),
        missing(edited, "![](../bg/gone.png \"cg\")", "story/bg/gone.png")
      ])
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)))

  it.effect("is the same project from a tsconfig another TypeScript parsed", () =>
    Effect.gen(function*() {
      const root = yield* scratch({ "game/tsconfig.json": mapper({ storyRoot: "scenes" }) })
      const path = yield* Path.Path
      const tsconfig = path.join(root, "game/tsconfig.json")
      const read = yield* open(root)
      const given = yield* Project.fromParsed(tsconfig, { contentMappers: [{ package: "@sumi/content-mapper", options: { storyRoot: "scenes" } }] })
      assert.deepStrictEqual([given.tsconfig, given.options], [read.tsconfig, read.options])
      const reason = (raw: unknown) => Project.fromParsed(tsconfig, raw).pipe(Effect.flip, Effect.map((error) => error.reason._tag))
      assert.strictEqual(yield* reason({ compilerOptions: {} }), "NotConfigured")
      assert.strictEqual(yield* reason({ contentMappers: [{ package: "@sumi/content-mapper", options: { storyRoot: 1 } }] }), "InvalidOptions")
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)))

  it.effect("says what is wrong with a project it cannot use", () =>
    Effect.gen(function*() {
      const root = yield* scratch({
        "plain/tsconfig.json": JSON.stringify({ compilerOptions: { strict: true } }),
        "invalid/tsconfig.json": mapper({ storyRoot: 1 })
      })
      const reason = (tsconfig: string) =>
        open(root, tsconfig).pipe(
          Effect.as("succeeded"),
          Effect.catchTag("ProjectError", (error) => Effect.succeed(error.reason._tag))
        )
      assert.strictEqual(yield* reason("missing/tsconfig.json"), "ConfigNotFound")
      assert.strictEqual(yield* reason("plain/tsconfig.json"), "NotConfigured")
      assert.strictEqual(yield* reason("invalid/tsconfig.json"), "InvalidOptions")
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)))
})
