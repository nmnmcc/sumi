/** `tsc --runExternalCode` on a project whose stories are Markdown. */
import * as Fs from "node:fs"
import * as Path from "node:path"
import { NodeServices } from "@effect/platform-node"
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import { positionOf } from "./support/Source.ts"
import * as Workspace from "./support/Workspace.ts"

const root = Workspace.make("tsc")

/** `file(line,col): code` for each error tsc reports, positions one-based as tsc prints them. */
const tsc = Effect.fn(function*(project: string) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
  const output = yield* spawner.string(
    ChildProcess.make(Workspace.tsc, ["-p", project, "--runExternalCode", "--pretty", "false"], { cwd: root }),
    { includeStderr: true }
  )
  return { output, errors: [...output.matchAll(/^(\S+)\((\d+),(\d+)\): error (\w+):/gm)].map(([, file, line, column, code]) => `${file}(${line},${column}): ${code}`) }
}, Effect.provide(NodeServices.layer))

const at = (file: string, token: string, code: string) => {
  const { line, character } = positionOf(file, token)
  return `${file}(${line + 1},${character + 1}): ${code}`
}

/** A tsconfig of the fixture's settings with only `stories`, and `options` for the mapper. */
const project = (name: string, stories: ReadonlyArray<string>, options: object = {}) => {
  Fs.writeFileSync(
    Path.join(root, `tsconfig.${name}.json`),
    JSON.stringify({ extends: "./tsconfig.json", include: ["src", ...stories.map((story) => `story/${story}`)], contentMappers: [{ package: "@sumi/content-mapper", options }] })
  )
  return `tsconfig.${name}.json`
}

describe("tsc", () => {
  it.effect("type-checks stories with the game and the runtime", () =>
    Effect.gen(function*() {
      const { errors } = yield* tsc(project("valid", ["start.md"]))
      expect(errors).toEqual([])
    }), 60_000)

  it.effect("reports type errors in a story at the Markdown that caused them, links included", () =>
    Effect.gen(function*() {
      const { errors } = yield* tsc(project("typed", ["start.md", "bad.md"]))
      expect(errors.sort()).toEqual([
        at("story/bad.md", "生气", "TS2345"),
        at("story/bad.md", "鲍勃", "TS2339"),
        at("story/bad.md", "hp", "TS2339"),
        at("story/bad.md", "cash", "TS2339"),
        at("story/bad.md", "mony", "TS2551"),
        // A link imports its target: a missing heading or file is an import error.
        at("story/bad.md", "#没有", "TS2305"),
        at("story/bad.md", "nowhere.md", "TS2307")
      ].sort())
    }), 60_000)

  it.effect("reports the mapper's errors, which hold back type errors as syntax errors do", () =>
    Effect.gen(function*() {
      const { errors } = yield* tsc(project("broken", ["start.md", "bad.md", "broken.md"]))
      expect(errors).toEqual([at("story/broken.md", "https://example.com", "sumi1002")])
    }), 60_000)

  it.effect("reports invalid mapper options at the tsconfig", () =>
    Effect.gen(function*() {
      const { output } = yield* tsc(project("invalid", ["start.md"], { storyRoot: 1 }))
      expect(output).toMatch(/tsconfig\.invalid\.json\(\d+,\d+\): error sumi9000: Expected string/)
    }), 60_000)
})
