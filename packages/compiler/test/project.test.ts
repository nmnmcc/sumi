/**
 * Compile the fixture project, type-check the generated modules with the real
 * TypeScript, and play them on the real runtime. Where TypeScript reports
 * errors in the Markdown is tested through the real content mapper, in
 * `@sumi/content-mapper`.
 *
 * The output holds the generated modules without the Markdown, as a build
 * would: a link imports `./b.md`, which a bundler (and TypeScript's `bundler`
 * resolution, the fixture's) finds as `b.md.ts`. Through the content mapper
 * the Markdown is itself the module.
 */
import { execFileSync } from "node:child_process"
import * as Fs from "node:fs"
import * as Path from "node:path"
import { assert, describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import * as Testing from "@sumi/core/testing"
import { compile } from "../src/index.ts"
import { options, project } from "./helpers.ts"

const out = Path.join(import.meta.dirname, ".generated/project")
Fs.rmSync(out, { recursive: true, force: true })
Fs.cpSync(project, out, { recursive: true, filter: (path) => !path.endsWith(".md") })

for (const fileKey of ["ch1.md", "routes/b.md", "bad.md"]) {
  const fileName = Path.join(out, "story", fileKey)
  const source = Fs.readFileSync(Path.join(project, "story", fileKey), "utf8")
  Fs.writeFileSync(`${fileName}.ts`, compile({ fileName, source, options: { ...options, projectRoot: out } }).code)
}

const typeErrors = (): ReadonlyArray<{ readonly file: string; readonly line: number; readonly column: number; readonly message: string }> => {
  const tsc = Path.resolve(import.meta.dirname, "../../../node_modules/.bin/tsc")
  try {
    execFileSync(tsc, ["-p", out, "--pretty", "false"], { encoding: "utf8" })
    return []
  } catch (error) {
    const stdout = (error as { stdout: string }).stdout
    return [...stdout.matchAll(/^(.+?)\((\d+),(\d+)\): error (TS\d+: .*)$/gm)].map(([, file, line, column, message]) => ({
      file: Path.relative(Path.join(out, "story"), Path.resolve(file!)),
      line: Number(line),
      column: Number(column),
      message: message!
    }))
  }
}

describe("generated modules", () => {
  const errors = typeErrors()

  it("type-check against the game and the runtime", () => {
    expect(errors.filter((e) => e.file !== "bad.md.ts")).toEqual([])
  })

  it.effect("play on the runtime: every branch ends", () =>
    Effect.gen(function*() {
      const load = async (fileKey: string) => (await import(Path.join(out, "story", `${fileKey}.ts`))).story
      const game = (yield* Effect.promise(() => import(Path.join(out, "src/game.ts")))).default
      const stories = {
        "ch1.md": yield* Effect.promise(() => load("ch1.md")),
        "routes/b.md": yield* Effect.promise(() => load("routes/b.md"))
      }
      const report = yield* Testing.explore(stories).pipe(Effect.provide(Testing.layer(game, stories)))
      assert.deepStrictEqual(report.failures, [])
      assert.strictEqual(report.endings, 4)
      assert.deepStrictEqual(report.unvisited, [])
    }))
})
