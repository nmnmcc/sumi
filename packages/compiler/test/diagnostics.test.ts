import * as Path from "node:path"
import { describe, expect, it } from "vitest"
import { Codes, compile } from "../src/index.ts"
import { compileStory, options, project } from "./helpers.ts"

const diagnose = (source: string) =>
  compileStory("t.md", source).diagnostics.map((d) => [d.code, d.category, source.slice(d.start, d.start + d.length)])

describe("diagnostics", () => {
  it("reports links that are not story targets", () => {
    expect(diagnose("## a\n\n[x](https://example.com)\n\n[y](../../up.md)\n")).toEqual([
      [Codes.InvalidTarget, "error", "https://example.com"],
      [Codes.InvalidTarget, "error", "../../up.md"]
    ])
  })

  it("reports malformed menus", () => {
    expect(diagnose("## a\n\n- [x](#a)\n- plain\n\nText.\n\n- note\n- note\n")).toEqual([
      [Codes.ItemWithoutLink, "error", "- plain"],
      [Codes.NotAMenu, "warning", "- note\n- note"]
    ])
  })

  it("reports invalid frontmatter and cast names", () => {
    expect(diagnose("---\ncast: [show, 爱丽丝, a-b]\n---\n")).toEqual([
      [Codes.InvalidCastName, "error", "show"],
      [Codes.InvalidCastName, "error", "a-b"]
    ])
    expect(diagnose("---\n[1, 2]\n---\n").map(([code]) => code)).toEqual([Codes.InvalidFrontmatter])
  })

  it("warns about Markdown it ignores", () => {
    expect(diagnose("## a\n\n| a |\n|---|\n| 1 |\n").map(([code]) => code)).toEqual([Codes.Unsupported])
  })

  it("keys stories outside the story root by file name", () => {
    const result = compile({ fileName: Path.join(project, "notes/x.md"), source: "Hi.", options })
    expect(result.manifest.fileKey).toBe("x.md")
    expect(result.diagnostics.map((d) => d.code)).toEqual([Codes.OutsideStoryRoot])
  })
})
