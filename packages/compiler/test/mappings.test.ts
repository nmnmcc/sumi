import { describe, expect, it } from "vitest"
import { sourceOffset, SpanMapKind } from "../src/index.ts"
import { compileStory, fixture, mappedPairs } from "./helpers.ts"

const stories = ["ch1.md", "routes/b.md", "bad.md"]

describe("span map", () => {
  it.each(stories)("%s: segments are ordered and disjoint in the generated code, within both texts, verbatim ones identical", (fileKey) => {
    const { result, source } = fixture(fileKey)
    let virtualEnd = 0
    for (const [v, vl, o, ol, kind] of result.mappings) {
      expect(v).toBeGreaterThanOrEqual(virtualEnd)
      expect(v + vl).toBeLessThanOrEqual(result.code.length)
      expect(o + ol).toBeLessThanOrEqual(source.length)
      if (kind === SpanMapKind.Verbatim) expect(result.code.slice(v, v + vl)).toBe(source.slice(o, o + ol))
      virtualEnd = v + vl
    }
  })

  it.each(stories)("%s: original spans may cross and repeat, but never partly overlap or nest", (fileKey) => {
    // TypeScript's rule (typescript-go internal/spanmap, `Validate`): ordered by original start, end and
    // virtual start, a span that is not identical to the previous one starts at or after its end. A map
    // that breaks it makes the whole file an empty module.
    const { result } = fixture(fileKey)
    const spans = result.mappings
      .map(([v, , o, ol]) => ({ v, start: o, end: o + ol }))
      .sort((a, b) => a.start - b.start || a.end - b.end || a.v - b.v)
    for (const [i, span] of spans.entries()) {
      const previous = spans[i - 1]
      if (previous === undefined || (previous.start === span.start && previous.end === span.end)) continue
      expect(span.start, `span at ${span.start} overlaps the one at ${previous.start}`).toBeGreaterThanOrEqual(previous.end)
    }
  })

  it("maps author code, speakers and links verbatim, cast names and headings as aliases, labels as atoms", () => {
    const { result, source } = fixture("ch1.md")
    const pairs = mappedPairs(result, source)
    expect(pairs).toContainEqual(["$.money >= 100", "$.money >= 100", SpanMapKind.Verbatim])
    expect(pairs).toContainEqual(["难过", "难过", SpanMapKind.Verbatim])
    // The quotes around it map to its edges, so an error on the literal covers exactly the name.
    expect(pairs.filter(([code, original]) => code === "\"" && original === "")).not.toHaveLength(0)
    // The speaker verbatim (TypeScript colours it), the frontmatter's name as an alias.
    expect(pairs.filter(([code]) => code === "爱丽丝").map(([, , kind]) => kind)).toEqual(
      expect.arrayContaining([SpanMapKind.Verbatim, SpanMapKind.Alias])
    )
    expect(pairs).toContainEqual(["\"清晨\"", "清晨", SpanMapKind.Atom])
    // A link is an import: the anchor is the imported name, the path the module.
    expect(pairs).toContainEqual(["#start", "#start", SpanMapKind.Verbatim])
    expect(pairs).toContainEqual(["./routes/b.md", "./routes/b.md", SpanMapKind.Verbatim])
    expect(pairs).toContainEqual(["#约会", "#约会", SpanMapKind.Verbatim])
    // What a heading exports stands for the heading, where going to a link's definition lands.
    expect(pairs).toContainEqual(["$label2", "约会", SpanMapKind.Alias])
    expect(pairs).toContainEqual(["const greet = (name: string) => `你好，${name}`", "const greet = (name: string) => `你好，${name}`", SpanMapKind.Verbatim])
  })

  it("imports each link from the story it names", () => {
    const result = compileStory("routes/a.md", "## a\n\n[x](b.md#c)\n\n[y](../ch1.md)\n\n[z](#a)\n")
    expect(result.diagnostics).toEqual([])
    expect(result.code.match(/^import \{ .* \} from ".*"$/gm)?.map((line) => line.replace(/\$link\d+/, "$link"))).toEqual([
      `import { "#c" as $link } from "./b.md"`,
      `import { "#" as $link } from "../ch1.md"`,
      `import { "#a" as $link } from "./a.md"`
    ])
    expect(result.code).toMatch(/^export \{\n  \$story as story,\n  \$file as "#",\n  \$label0 as "#a",\n\}$/m)
  })

  it("maps a link that is not written as is (percent-encoded) as a whole", () => {
    const source = "## a\n\n[x](%E7%AB%A0.md#%E7%BA%A6)\n"
    const result = compileStory("a.md", source)
    expect(result.code).toMatch(/^import \{ "#约" as \$link\d+ \} from "\.\/章\.md"$/m)
    expect(mappedPairs(result, source)).toEqual(expect.arrayContaining([
      ["#约", "#%E7%BA%A6", SpanMapKind.Atom],
      ["章.md", "%E7%AB%A0.md", SpanMapKind.Atom]
    ]))
  })

  it("maps escaped expression names as a whole", () => {
    const result = compileStory("q.md", "## a\n\n**A**（\"x\"）：Hi.\n")
    expect(result.code).toContain(String.raw`Sumi.express(game.cast.A, "\"x\"")`)
    expect(result.mappings.some(([, , , , kind]) => kind === SpanMapKind.Atom)).toBe(true)
  })
})

describe("sourceOffset", () => {
  it("maps generated offsets in TypeScript blocks back to the same characters, others to the closest span before", () => {
    const source = "## a\n\n```ts\nconst b = (\n```\n\n`$.x = 1`\n"
    const result = compileStory("s.md", source)
    const code = result.code
    expect(sourceOffset(result.mappings, code.indexOf("const b = ("))).toBe(source.indexOf("const b = ("))
    expect(sourceOffset(result.mappings, code.indexOf("(\n") )).toBe(source.indexOf("(\n"))
    expect(sourceOffset(result.mappings, code.indexOf("$.x = 1") + 4)).toBe(source.indexOf("$.x = 1") + 4)
    expect(sourceOffset(result.mappings, 0)).toBe(0)
    const end = result.mappings.at(-1)!
    expect(sourceOffset(result.mappings, code.length)).toBe(end[2] + end[3])
  })
})

describe("source map", () => {
  it("points generated statements at their Markdown lines", () => {
    const { result } = fixture("routes/b.md")
    expect(result.sourceMap.sources).toEqual(["b.md"])
    expect(result.sourceMap.sourcesContent?.[0]).toContain("这里是 B")
    expect(result.sourceMap.mappings).not.toBe("")
  })
})
