/**
 * A copy of the fixture project, in which `@sumi/content-mapper` resolves to
 * this package, as it would for a project that depends on it.
 */
import * as Fs from "node:fs"
import * as Path from "node:path"
import { pathToFileURL } from "node:url"

const fixture = Path.join(import.meta.dirname, "../fixtures/project")
const pkg = Path.join(import.meta.dirname, "../..")

export const tsc = Path.join(pkg, "node_modules/.bin/tsc")

export const make = (name: string): string => {
  const root = Path.join(import.meta.dirname, "../.generated", name)
  Fs.rmSync(root, { recursive: true, force: true })
  Fs.cpSync(fixture, root, { recursive: true })
  Fs.mkdirSync(Path.join(root, "node_modules/@sumi"), { recursive: true })
  Fs.symlinkSync(pkg, Path.join(root, "node_modules/@sumi/content-mapper"), "dir")
  return root
}

export const uri = (root: string, file: string): string => pathToFileURL(Path.join(root, file)).href

/** The source text of `file` in `root` at a zero-based line. */
export const lineOf = (root: string, file: string, line: number): string =>
  Fs.readFileSync(Path.join(root, file), "utf8").split("\n")[line] ?? ""
