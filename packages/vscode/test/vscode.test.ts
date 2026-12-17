/**
 * The extension in the VS Code installed on this machine, isolated: its own
 * user and extensions directories, holding only TypeScript's extension
 * (`typescriptteam.native-preview`, whose language server is the TypeScript
 * of this repository), on a copy of the demo. `vscode/suite.ts` runs inside
 * it and records what VS Code shows.
 *
 * `SUMI_VSCODE` names VS Code's executable and `SUMI_NATIVE_PREVIEW` the
 * extension's directory when they are not where VS Code puts them.
 */
import { NodeServices } from "@effect/platform-node"
import { assert, describe, expect, layer } from "@effect/vitest"
import { compile } from "@sumi/compiler"
import { build } from "esbuild"
import { Context, Effect, Fiber, FileSystem, Layer, Path as EffectPath, Stream } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import * as Fs from "node:fs"
import * as Os from "node:os"
import * as Path from "node:path"
import { bundle } from "../build.ts"

const here = import.meta.dirname
const extension = Path.join(here, "..")
const demo = Path.join(here, "../../../examples/demo")

interface Step {
  readonly value?: unknown
  readonly error?: string
}

/** What the suite recorded, and the copy of the demo it ran on. */
class Run extends Context.Service<Run, {
  readonly project: string
  readonly results: Readonly<Record<string, Step>>
}>()("@sumi/vscode/test/Run") {}

const firstExisting = Effect.fnUntraced(function*(what: string, candidates: ReadonlyArray<string | undefined>) {
  const fs = yield* FileSystem.FileSystem
  for (const candidate of candidates) {
    if (candidate !== undefined && (yield* fs.exists(candidate))) return candidate
  }
  return yield* Effect.die(new Error(`${what} not found; looked at: ${candidates.filter(Boolean).join(", ")}`))
})

const run = Layer.effect(
  Run,
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* EffectPath.Path
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
    const home = Os.homedir()

    const code = yield* firstExisting("VS Code", [process.env["SUMI_VSCODE"], "/Applications/Visual Studio Code.app/Contents/MacOS/Code", "/usr/share/code/code"])
    const installed = path.join(home, ".vscode/extensions")
    const nativePreview = yield* firstExisting("typescriptteam.native-preview", [
      process.env["SUMI_NATIVE_PREVIEW"],
      ...(yield* fs.readDirectory(installed).pipe(Effect.orElseSucceed(() => [])))
        .filter((name) => name.startsWith("typescriptteam.native-preview-"))
        .sort()
        .reverse()
        .map((name) => path.join(installed, name))
    ])

    const tmp = path.join(here, ".tmp")
    yield* fs.makeDirectory(tmp, { recursive: true })
    const root = yield* fs.makeTempDirectoryScoped({ directory: tmp })

    // The demo, with one line id unpinned for the suite to pin.
    const project = path.join(root, "demo")
    for (const entry of ["index.html", "locales", "package.json", "src", "story", "tsconfig.json", "vite.config.ts"]) {
      yield* fs.copy(path.join(demo, entry), path.join(project, entry))
    }
    yield* fs.symlink(path.join(demo, "node_modules"), path.join(project, "node_modules"))
    const tsconfig = JSON.parse(yield* fs.readFileString(path.join(demo, "tsconfig.json")))
    yield* fs.writeFileString(path.join(project, "tsconfig.json"), JSON.stringify({ ...tsconfig, extends: path.join(demo, tsconfig.extends) }, null, 2))
    const start = yield* fs.readFileString(path.join(demo, "story/start.md"))
    yield* fs.writeFileString(path.join(project, "story/start.md"), start.replace("<!-- #sb5dyz -->", ""))
    yield* fs.writeFileString(path.join(project, "README.md"), "# Notes\n\n**Note**: this is not a story.\n\n[A link](#notes)\n")

    // VS Code's directories, the extension and the suite.
    const extensions = path.join(root, "extensions")
    yield* fs.makeDirectory(extensions)
    yield* fs.symlink(nativePreview, path.join(extensions, path.basename(nativePreview)))
    yield* fs.makeDirectory(path.join(root, "user/User"), { recursive: true })
    yield* fs.writeFileString(path.join(root, "user/User/settings.json"), JSON.stringify({
      "js/ts.tsdk.path": yield* fs.realPath(path.join(extension, "node_modules/typescript")),
      "workbench.startupEditor": "none",
      "security.workspace.trust.enabled": false,
      "extensions.autoUpdate": false,
      "extensions.autoCheckUpdates": false,
      "update.mode": "none",
      "telemetry.telemetryLevel": "off",
      "editor.wordBasedSuggestions": "off",
      "git.enabled": false
    }))
    yield* Effect.promise(() => bundle(extension))
    yield* Effect.promise(() =>
      build({ entryPoints: [path.join(here, "vscode/suite.ts")], outfile: path.join(root, "suite.cjs"), bundle: true, platform: "node", format: "cjs", external: ["vscode"], logLevel: "warning" })
    )
    const results = path.join(root, "results.json")
    yield* fs.writeFileString(path.join(root, "suite.json"), JSON.stringify({ project, results }))

    // Not VS Code's own environment, when the tests run in its terminal: that would hand the run to it.
    const env = Object.fromEntries(
      Object.entries(process.env).filter(([key]) => !/^(VSCODE_|ELECTRON_)/.test(key) && key !== "NODE_OPTIONS")
    ) as Record<string, string>
    const vscode = yield* spawner.spawn(ChildProcess.make(code, [
      `--user-data-dir=${path.join(root, "user")}`,
      `--extensions-dir=${extensions}`,
      `--extensionDevelopmentPath=${extension}`,
      `--extensionTestsPath=${path.join(root, "suite.cjs")}`,
      "--disable-workspace-trust",
      "--skip-welcome",
      "--skip-release-notes",
      project
    ], { env, extendEnv: false }))
    const log = yield* Stream.merge(vscode.stdout, vscode.stderr).pipe(Stream.decodeText, Stream.mkString, Effect.forkScoped)
    const exit = yield* vscode.exitCode
    if (!(yield* fs.exists(results))) {
      return yield* Effect.die(new Error(`VS Code exited (${exit}) without results:\n${(yield* Fiber.join(log)).slice(-4000)}`))
    }
    return Run.of({ project, results: JSON.parse(yield* fs.readFileString(results)) })
  })
).pipe(Layer.provide(NodeServices.layer))

const value = (results: Readonly<Record<string, Step>>, name: string): unknown => {
  const step = results[name]
  if (step === undefined) throw new Error(`The suite did not get to "${name}".`)
  if (step.error !== undefined) throw new Error(`"${name}" failed in VS Code:\n${step.error}`)
  return step.value
}

layer(run, { timeout: 240_000, excludeTestServices: true })("in VS Code", (it) => {
  const story = (project: string) => {
    const fileName = Path.join(project, "story/start.md")
    const source = Fs.readFileSync(Path.join(demo, "story/start.md"), "utf8")
    const options = { projectRoot: project, storyRoot: "story", gameModule: "src/game.ts", runtimeModule: "@sumi/core/story" }
    return compile({ fileName, source, options }).manifest
  }

  describe("TypeScript's language server", () => {
    it.effect("is handed the stories: hovers come from the project's types", () =>
      Effect.gen(function*() {
        const { results } = yield* Run
        expect((value(results, "hover") as ReadonlyArray<string>).join("\n")).toContain("coins: number")
      }))

    it.effect("colours speakers like the code they stand for", () =>
      Effect.gen(function*() {
        const { results } = yield* Run
        assert.deepStrictEqual(value(results, "speakers"), [["阿遥", "property"]])
      }))

    it.effect("leaves Markdown outside the story root alone", () =>
      Effect.gen(function*() {
        const { results } = yield* Run
        assert.deepStrictEqual(value(results, "outside the story root"), { lenses: [], diagnostics: [] })
      }))
  })

  it.effect("VS Code's Markdown completes every label's anchor as the compiler makes it", () =>
    Effect.gen(function*() {
      const { project, results } = yield* Run
      const anchors = story(project).labels.filter((label) => label.anchor !== "").map((label) => `#${label.anchor}`)
      expect(value(results, "anchors")).toEqual(expect.arrayContaining(anchors))
    }))

  it.effect("puts a lens to play from at the top and at each label", () =>
    Effect.gen(function*() {
      const { project, results } = yield* Run
      const lens = (line: number, target: string) => [line, "$(play) Play from here", "sumi.play", ["story/start.md", target]]
      const labels = story(project).labels.filter((label) => label.anchor !== "")
      assert.deepStrictEqual(value(results, "lenses"), [lens(0, "start.md"), ...labels.map((label) => lens(label.line, label.target))])
    }))

  it.effect("pins line ids in the open story", () =>
    Effect.gen(function*() {
      const { results } = yield* Run
      assert.strictEqual(value(results, "pin"), Fs.readFileSync(Path.join(demo, "story/start.md"), "utf8"))
    }))

  it.effect("plays from a label: starts the dev server once, opens the game in VS Code's browser", () =>
    Effect.gen(function*() {
      const { results } = yield* Run
      // Played twice (from a lens, then from the palette): one server, two tabs showing the game.
      assert.deepStrictEqual(value(results, "play"), { title: "末班车", running: 1, shown: 2 })
    }))

  it.effect("shows the story flow in a panel", () =>
    Effect.gen(function*() {
      const { results } = yield* Run
      assert.deepStrictEqual(value(results, "flow"), ["Story flow"])
    }))
})
