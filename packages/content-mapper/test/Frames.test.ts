import { describe, expect, it } from "vitest"
import * as Frames from "../src/serialization/Frames.ts"

const text = new TextDecoder()

describe("Frames", () => {
  it("splits a byte stream into bodies whatever the chunking, counting bytes not characters", () => {
    const stream = new Uint8Array([...Frames.encode(`{"a":"墨"}`), ...Frames.encode(`{"b":2}`)])
    for (const size of [1, 3, 7, stream.length]) {
      const decode = Frames.makeDecoder()
      const bodies: Array<string> = []
      for (let i = 0; i < stream.length; i += size) bodies.push(...decode(stream.subarray(i, i + size)).map((body) => text.decode(body)))
      expect(bodies).toEqual([`{"a":"墨"}`, `{"b":2}`])
    }
  })
})
