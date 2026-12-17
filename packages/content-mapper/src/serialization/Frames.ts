/**
 * Base-protocol framing, shared by language servers and content mappers:
 * `Content-Length: n\r\n\r\n` followed by n bytes of UTF-8 JSON.
 */
const separator = new Uint8Array([13, 10, 13, 10])
const encoder = new TextEncoder()
const decoder = new TextDecoder()

const indexOfSeparator = (bytes: Uint8Array): number => {
  for (let i = 0; i + separator.length <= bytes.length; i++) {
    if (separator.every((byte, j) => bytes[i + j] === byte)) return i
  }
  return -1
}

const concat = (a: Uint8Array, b: Uint8Array): Uint8Array => {
  const bytes = new Uint8Array(a.length + b.length)
  bytes.set(a)
  bytes.set(b, a.length)
  return bytes
}

/** One frame holding `body`. */
export const encode = (body: Uint8Array | string): Uint8Array => {
  const bytes = typeof body === "string" ? encoder.encode(body) : body
  return concat(encoder.encode(`Content-Length: ${bytes.length}\r\n\r\n`), bytes)
}

/**
 * A decoder for one byte stream: each call takes the next chunk and returns
 * the bodies of the frames it completes, keeping what is left for the next.
 */
export const makeDecoder = (): (chunk: Uint8Array | string) => ReadonlyArray<Uint8Array> => {
  let buffer: Uint8Array = new Uint8Array(0)
  return (chunk) => {
    buffer = concat(buffer, typeof chunk === "string" ? encoder.encode(chunk) : chunk)
    const bodies: Array<Uint8Array> = []
    for (;;) {
      const end = indexOfSeparator(buffer)
      if (end < 0) return bodies
      const length = /^content-length: *(\d+)\s*$/im.exec(decoder.decode(buffer.subarray(0, end)))?.[1]
      if (length === undefined) throw new Error("frame without a Content-Length header")
      const start = end + separator.length
      if (buffer.length < start + Number(length)) return bodies
      bodies.push(buffer.subarray(start, start + Number(length)))
      buffer = buffer.subarray(start + Number(length))
    }
  }
}
