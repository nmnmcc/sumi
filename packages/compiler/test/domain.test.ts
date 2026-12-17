import { Schema } from "effect"
import { describe, expect, it } from "vitest"
import { CompileResult, parse, Story } from "../src/index.ts"
import { fixture } from "./helpers.ts"

describe("domain schemas", () => {
  it.each(["ch1.md", "routes/b.md", "bad.md"])("%s: the compile result and the IR are what their schemas say", (fileKey) => {
    const { result, source } = fixture(fileKey)
    expect(Schema.decodeUnknownSync(CompileResult)(result)).toEqual(result)
    const { story } = parse(source, fileKey)
    expect(Schema.decodeUnknownSync(Story.Story)(story)).toEqual(story)
  })
})
