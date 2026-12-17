/** The language server TypeScript's VS Code extension runs, on Markdown stories. */
import * as Path from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, layer } from "@effect/vitest"
import { Effect } from "effect"
import { Lsp } from "./support/Lsp.ts"
import { positionOf, textOf } from "./support/Source.ts"
import * as Workspace from "./support/Workspace.ts"

const root = Workspace.make("lsp")

interface Range {
  readonly start: { readonly line: number; readonly character: number }
  readonly end: { readonly line: number; readonly character: number }
}
interface Location {
  readonly uri: string
  readonly range: Range
}

/** `file:line text`, for a location in the fixture. */
const describeLocation = ({ uri, range }: Location) => {
  const file = Path.relative(root, fileURLToPath(uri))
  return `${file}:${range.start.line} ${textOf(file, range)}`
}

const inside = (file: string, token: string, offset = 1) => {
  const { line, character } = positionOf(file, token)
  return { line, character: character + offset }
}

layer(Lsp.layer(root), { timeout: 60_000 })("language server", (it) => {
  describe("diagnostics", () => {
    const diagnosticsOf = Effect.fn(function*(file: string) {
      const lsp = yield* Lsp
      yield* lsp.open(file)
      const report = (yield* lsp.request("textDocument/diagnostic", { textDocument: { uri: Workspace.uri(root, file) } })) as {
        readonly items: ReadonlyArray<{ readonly range: Range; readonly code: string | number; readonly source?: string }>
      }
      return report.items.map(({ range, code, source }) => `${textOf(file, range)} ${source === "sumi" ? "sumi" : ""}${code}`).sort()
    })

    it.effect("cover exactly the Markdown that caused them", () =>
      Effect.gen(function*() {
        expect(yield* diagnosticsOf("story/bad.md")).toEqual(
          ["生气 2345", "鲍勃 2339", "hp 2339", "cash 2339", "mony 2551", "#没有 2305", "nowhere.md 2307"].sort()
        )
      }))

    it.effect("include the mapper's errors next to type errors", () =>
      Effect.gen(function*() {
        expect(yield* diagnosticsOf("story/broken.md")).toEqual(["https://example.com sumi1002", "hp 2339"].sort())
      }))

    it.effect("say on the Markdown that content after a jump never runs", () =>
      Effect.gen(function*() {
        expect(yield* diagnosticsOf("story/dead.md")).toEqual(["`$.love += 1 7027"])
      }))

    it.effect("leave Markdown outside the story root alone", () =>
      Effect.gen(function*() {
        expect(yield* diagnosticsOf("README.md")).toEqual([])
      }))
  })

  describe("on a speaker", () => {
    it.effect("hover shows the cast member", () =>
      Effect.gen(function*() {
        const lsp = yield* Lsp
        yield* lsp.open("story/start.md")
        const hover = (yield* lsp.at("textDocument/hover", "story/start.md", inside("story/start.md", "**爱丽丝**（", 3))) as {
          readonly contents: { readonly value: string }
          readonly range: Range
        }
        expect(hover.contents.value).toContain(`爱丽丝: CastMember<"微笑" | "难过">`)
        expect(textOf("story/start.md", hover.range)).toBe("爱丽丝")
      }))

    it.effect("definition goes to the character in the game module", () =>
      Effect.gen(function*() {
        const lsp = yield* Lsp
        const [definition] = (yield* lsp.at("textDocument/definition", "story/start.md", inside("story/start.md", "**爱丽丝**（", 3))) as ReadonlyArray<Location>
        expect(definition?.uri).toBe(Workspace.uri(root, "src/game.ts"))
        expect(Workspace.lineOf(root, "src/game.ts", definition!.range.start.line)).toContain("爱丽丝: defineCharacter")
      }))

    it.effect("is coloured like the code it stands for", () =>
      Effect.gen(function*() {
        const lsp = yield* Lsp
        yield* lsp.open("story/start.md")
        const { data } = (yield* lsp.request("textDocument/semanticTokens/full", {
          textDocument: { uri: Workspace.uri(root, "story/start.md") }
        })) as { readonly data: ReadonlyArray<number> }
        // Relative encoding: [line delta, start delta (on the same line), length, type, modifiers] per token.
        const tokens: Array<readonly [string, string | undefined]> = []
        for (let i = 0, line = 0, start = 0; i < data.length; i += 5) {
          line += data[i]!
          start = data[i] === 0 ? start + data[i + 1]! : data[i + 1]!
          tokens.push([Workspace.lineOf(root, "story/start.md", line).slice(start, start + data[i + 2]!), lsp.tokenTypes[data[i + 3]!]])
        }
        expect(tokens).toContainEqual(["爱丽丝", "property"])
      }))

    it.effect("completion inside the expression offers the character's expressions", () =>
      Effect.gen(function*() {
        const lsp = yield* Lsp
        const completion = (yield* lsp.at("textDocument/completion", "story/start.md", inside("story/start.md", "难过", 1))) as {
          readonly items: ReadonlyArray<{ readonly label: string }>
        }
        expect(completion.items.map(({ label }) => label).sort()).toEqual(["微笑", "难过"])
      }))
  })

  describe("on a link", () => {
    const definitionOf = Effect.fn(function*(file: string, token: string) {
      const lsp = yield* Lsp
      yield* lsp.open(file)
      const locations = (yield* lsp.at("textDocument/definition", file, inside(file, token))) as ReadonlyArray<Location>
      return locations.map(describeLocation)
    })

    it.effect("definition goes to the heading in another story", () =>
      Effect.gen(function*() {
        expect(yield* definitionOf("story/start.md", "#入口")).toEqual([`story/side.md:${positionOf("story/side.md", "## 入口").line} 入口`])
      }))

    it.effect("definition goes to the heading in the same story", () =>
      Effect.gen(function*() {
        expect(yield* definitionOf("story/start.md", "#结尾")).toEqual([`story/start.md:${positionOf("story/start.md", "## 结尾").line} 结尾`])
      }))

    it.effect("references of a heading are the links to it, across stories", () =>
      Effect.gen(function*() {
        const lsp = yield* Lsp
        yield* lsp.open("story/side.md")
        const references = (yield* lsp.at("textDocument/references", "story/start.md", inside("story/start.md", "## 结尾", 3), {
          context: { includeDeclaration: true }
        })) as ReadonlyArray<Location>
        expect(references.map(describeLocation).sort()).toEqual([
          `story/start.md:${positionOf("story/start.md", "#结尾", 0).line} #结尾`,
          `story/start.md:${positionOf("story/start.md", "#结尾", 1).line} #结尾`,
          `story/start.md:${positionOf("story/start.md", "## 结尾").line} 结尾`,
          `story/side.md:${positionOf("story/side.md", "#结尾").line} #结尾`,
          `story/dead.md:${positionOf("story/dead.md", "#结尾").line} #结尾`
        ].sort())
      }))

    it.effect("hover shows the target", () =>
      Effect.gen(function*() {
        const lsp = yield* Lsp
        const hover = (yield* lsp.at("textDocument/hover", "story/start.md", inside("story/start.md", "#入口"))) as {
          readonly contents: { readonly value: string }
          readonly range: Range
        }
        expect(hover.contents.value).toContain(`"side.md#入口"`)
        expect(textOf("story/start.md", hover.range)).toBe("#入口")
      }))

    it.effect("completion in the path offers the stories", () =>
      Effect.gen(function*() {
        const lsp = yield* Lsp
        const completion = (yield* lsp.at("textDocument/completion", "story/start.md", inside("story/start.md", "side.md", 0))) as {
          readonly items: ReadonlyArray<{ readonly label: string }>
        }
        expect(completion.items.map(({ label }) => label)).toContain("side.md")
      }))
  })

  describe("in author code", () => {
    it.effect("definition goes from a quote to the preamble", () =>
      Effect.gen(function*() {
        const lsp = yield* Lsp
        const [definition] = (yield* lsp.at("textDocument/definition", "story/start.md", inside("story/start.md", "greet(\"我\")", 2))) as ReadonlyArray<Location>
        expect(definition?.uri).toBe(Workspace.uri(root, "story/start.md"))
        expect(definition!.range).toEqual({ start: positionOf("story/start.md", "greet"), end: inside("story/start.md", "greet", 5) })
      }))

    it.effect("hover works in a menu item's condition", () =>
      Effect.gen(function*() {
        const lsp = yield* Lsp
        const hover = (yield* lsp.at("textDocument/hover", "story/start.md", inside("story/start.md", "money >= 100", 2))) as {
          readonly contents: { readonly value: string }
        }
        expect(hover.contents.value).toContain("money: number")
      }))

    it.effect("rename changes every use in the Markdown", () =>
      Effect.gen(function*() {
        const lsp = yield* Lsp
        const edit = (yield* lsp.at("textDocument/rename", "story/start.md", inside("story/start.md", "greet", 1), { newName: "hello" })) as {
          readonly changes: Record<string, ReadonlyArray<{ readonly range: Range; readonly newText: string }>>
        }
        const edits = edit.changes[Workspace.uri(root, "story/start.md")] ?? []
        expect(edits.map(({ range }) => textOf("story/start.md", range))).toEqual(["greet", "greet"])
      }))
  })
})
