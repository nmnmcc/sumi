import { describe, expect, it } from "vitest"
import { pinLineIds, TextEdit } from "../src/index.ts"
import { compileStory, fixture } from "./helpers.ts"

const pinned = (fileKey: string, source: string): string => TextEdit.apply(source, pinLineIds(source, fileKey))

/** What a line looks like to the runtime and to tools: its id, its text, where it is. */
const lines = (fileKey: string, source: string) =>
  compileStory(fileKey, source).manifest.lines.map(({ id, kind, speaker, text, line }) => ({ id, kind, speaker, text, line }))

describe("pinning line ids", () => {
  it("writes every hashed id into the story and changes no id, text or line", () => {
    const { source } = fixture("ch1.md")
    const after = pinned("ch1.md", source)
    expect(after).not.toBe(source)
    expect(lines("ch1.md", after)).toEqual(lines("ch1.md", source))
    expect(compileStory("ch1.md", after).diagnostics).toEqual(compileStory("ch1.md", source).diagnostics)
  })

  it("leaves explicit ids alone and has nothing left to pin afterwards", () => {
    const { source } = fixture("ch1.md")
    const after = pinned("ch1.md", source)
    expect(after).toContain("你有 `$.money` 元。<!-- #money -->\n")
    expect(pinLineIds(after, "ch1.md")).toEqual([])
  })

  it("puts the comment where the line ends: paragraphs, quotes and each choice's first line", () => {
    const source = [
      "## a",
      "",
      "**爱丽丝**：早。",
      "",
      "> 我想，",
      "> 也好。",
      "",
      "- [借给她](#a) `true`",
      "- [聊聊](#)",
      "  **我**：最近怎么样？",
      ""
    ].join("\n")
    const ids = compileStory("t.md", source).manifest.lines.map((line) => line.id.slice("t.md:".length))
    expect(pinned("t.md", source)).toBe([
      "## a",
      "",
      `**爱丽丝**：早。<!-- #${ids[0]} -->`,
      "",
      "> 我想，",
      `> 也好。<!-- #${ids[1]} -->`,
      "",
      `- [借给她](#a) \`true\`<!-- #${ids[2]} -->`,
      `- [聊聊](#)<!-- #${ids[3]} -->`,
      `  **我**：最近怎么样？<!-- #${ids[4]} -->`,
      ""
    ].join("\n"))
  })

  it("pins repeated lines with their numbered ids", () => {
    const source = "## a\n\n完。\n\n完。\n"
    const after = pinned("t.md", source)
    expect(after).toMatch(/^## a\n\n完。<!-- #([0-9a-z]+) -->\n\n完。<!-- #\1-2 -->\n$/)
    expect(lines("t.md", after)).toEqual(lines("t.md", source))
  })

  it("keeps Windows line breaks after the comment", () => {
    const source = "## a\r\n\r\n- [x](#a)  \r\n- [y](#a)\r\n"
    const after = pinned("t.md", source)
    expect(after).toMatch(/^## a\r\n\r\n- \[x\]\(#a\)<!-- #[0-9a-z]+ -->  \r\n- \[y\]\(#a\)<!-- #[0-9a-z]+ -->\r\n$/)
    expect(lines("t.md", after)).toEqual(lines("t.md", source))
  })
})
