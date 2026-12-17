import { describe, expect, it } from "@effect/vitest"
import * as Base63485 from "../src/domain/Base63485.ts"
import * as HtmlFile from "../src/domain/HtmlFile.ts"

const random = (size: number, seed: number): Uint8Array => {
  const bytes = new Uint8Array(size)
  let state = seed
  for (let i = 0; i < size; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    bytes[i] = state >>> 24
  }
  return bytes
}

const roundTrips = (bytes: Uint8Array) => {
  const text = Base63485.encode(bytes)
  expect(Base63485.decode(text, bytes.length)).toEqual(bytes)
  return text
}

describe("Base63485", () => {
  it("has 63485 digits: every code unit but surrogates, NUL, CR and <", () => {
    const units = Array.from({ length: Base63485.radix }, (_, digit) => Base63485.unitOf(digit))
    expect(new Set(units).size).toBe(63485)
    for (const unit of [0x0000, 0x000d, 0x003c, 0xd800, 0xdbff, 0xdc00, 0xdfff]) {
      expect(Base63485.digitOf(unit)).toBe(-1)
    }
    expect(units.every((unit) => Base63485.digitOf(unit) === units.indexOf(unit))).toBe(true)
  })

  it("round-trips empty, short and long inputs, every length up to 64 bytes", () => {
    expect(roundTrips(new Uint8Array())).toBe("")
    for (let size = 1; size <= 64; size++) roundTrips(random(size, size))
    roundTrips(new Uint8Array(1000).fill(0xff))
    roundTrips(new Uint8Array(1000))
    roundTrips(random(1 << 20, 7))
  })

  it("decodes any sequence of digits, which re-encodes to itself", () => {
    // All digits, ascending and descending: the last one may differ only in its padding.
    const ascending = Array.from({ length: Base63485.radix }, (_, digit) => String.fromCharCode(Base63485.unitOf(digit))).join("")
    for (const digits of [ascending, [...ascending].reverse().join("")]) {
      const bits = [...digits].reduce((sum, char) => {
        const digit = Base63485.digitOf(char.charCodeAt(0))
        return sum + (digit >= Base63485.radix - 0x8000 && digit < 0x8000 ? 15 : 16)
      }, 0)
      const bytes = Base63485.decode(digits, Math.floor(bits / 8))
      expect(Base63485.encode(bytes).slice(0, -1)).toBe(digits.slice(0, -1))
    }
  })

  it("grows random data by 0.4%", () => {
    const size = 1 << 20
    const text = Base63485.encode(random(size, 3))
    const growth = (text.length * 2) / size - 1
    expect(growth).toBeGreaterThan(0.0028)
    expect(growth).toBeLessThan(0.0041)
  })

  it("rejects text that is not Base63485, cut short, or longer than its size", () => {
    const text = Base63485.encode(random(10, 1))
    expect(() => Base63485.decode(`${text.slice(0, 2)}<${text.slice(3)}`, 10)).toThrow(/U\+003c at 2 is not a digit/)
    expect(() => Base63485.decode(text.slice(0, -1), 10)).toThrow(/fewer/)
    // A digit holds up to 2 bytes, so 8 of these 10 leave a whole digit over.
    expect(() => Base63485.decode(text, 8)).toThrow(/more/)
  })
})

const document: HtmlFile.Document = {
  title: "雨 & <晴>",
  lang: "zh",
  parts: [
    { path: "assets/index-abc.js", type: "text/javascript", encoding: "gzip", size: 3, data: Base63485.encode(new Uint8Array([1, 2, 3])), entry: true },
    { path: "assets/a \"b\".png", type: "image/png", encoding: "identity", size: 2, data: Base63485.encode(new Uint8Array([4, 5])), entry: false }
  ],
  boot: "for(let i=0;i<3;i++)console.log(i<2)"
}

describe("HtmlFile", () => {
  it("renders the parts into the head and the boot script into the body", () => {
    const html = HtmlFile.render(document)
    expect(html.startsWith("\uFEFF<!DOCTYPE html>\n<html lang=\"zh\">\n<head>\n")).toBe(true)
    expect(html).toContain("<title>雨 &amp; &lt;晴></title>")
    expect(html).toContain(
      `<script type="application/x-sumi" data-path="assets/index-abc.js" data-type="text/javascript" data-encoding="gzip" data-size="3" data-entry>${document.parts[0]!.data}</script>`
    )
    expect(html).toContain(`data-path="assets/a &quot;b&quot;.png" data-type="image/png" data-encoding="identity" data-size="2">`)
    expect(html.indexOf("<body>")).toBeLessThan(html.indexOf(`<script>${document.boot}</script>`))
  })

  it("is UTF-16LE with a byte order mark", () => {
    const html = HtmlFile.render(document)
    const bytes = HtmlFile.toBytes(html)
    expect([...bytes.subarray(0, 4)]).toEqual([0xff, 0xfe, 0x3c, 0x00])
    expect(new TextDecoder("utf-16le").decode(bytes)).toBe(html.slice(1))
  })

  it("refuses script text that would end its element early", () => {
    expect(() => HtmlFile.render({ ...document, boot: "a('</SCRIPT>')" })).toThrow(/<\/script/)
    expect(() => HtmlFile.render({ ...document, boot: "a('<!--')" })).toThrow(/<!--/)
  })

  it("gzips text-like files only", () => {
    expect(["app.js", "a.css", "a.json", "a.svg", "x.wasm"].map(HtmlFile.typeOf).every(HtmlFile.compressible)).toBe(true)
    expect(["a.png", "a.ogg", "a.woff2", "a.mp4", "a.bin"].map(HtmlFile.typeOf).some(HtmlFile.compressible)).toBe(false)
  })
})
