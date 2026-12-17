/**
 * The single-file game (SPEC.md 7.1): one UTF-16LE HTML document holding every
 * file of the build as Base63485 text in a `<script>` element, and the boot
 * script that serves them to the game. The build writes it once; the player's
 * data never goes into it (it is in the browser's storage, SPEC.md 8.2).
 *
 * No dependencies: the boot script inlines `partType`.
 */

/** `type` of the elements holding the build's files. */
export const partType = "application/x-sumi"

/** A file of the build, under the path the code asks for it by (`assets/x-hash.png`). */
export interface Part {
  readonly path: string
  readonly type: string
  /** `gzip` when the bytes were compressed before encoding. */
  readonly encoding: "gzip" | "identity"
  /** How many bytes `data` holds (after compression, if any). */
  readonly size: number
  /** The bytes in Base63485. */
  readonly data: string
  /** The module the boot script imports. */
  readonly entry: boolean
}

export interface Document {
  readonly title: string
  readonly lang: string
  readonly parts: ReadonlyArray<Part>
  /** The boot script's source. */
  readonly boot: string
}

const byExtension: Readonly<Record<string, string>> = {
  js: "text/javascript",
  mjs: "text/javascript",
  css: "text/css",
  html: "text/html",
  txt: "text/plain",
  json: "application/json",
  xml: "application/xml",
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  ico: "image/x-icon",
  mp3: "audio/mpeg",
  ogg: "audio/ogg",
  opus: "audio/ogg",
  oga: "audio/ogg",
  wav: "audio/wav",
  m4a: "audio/mp4",
  aac: "audio/aac",
  flac: "audio/flac",
  mp4: "video/mp4",
  webm: "video/webm",
  woff: "font/woff",
  woff2: "font/woff2",
  ttf: "font/ttf",
  otf: "font/otf",
  wasm: "application/wasm"
}

/** The media type of a file by its extension; `application/octet-stream` when unknown. */
export const typeOf = (path: string): string => {
  const dot = path.lastIndexOf(".")
  return (dot < 0 ? undefined : byExtension[path.slice(dot + 1).toLowerCase()]) ?? "application/octet-stream"
}

/** Text-like types are stored gzipped; media formats are compressed already. */
export const compressible = (type: string): boolean =>
  type.startsWith("text/") || type.endsWith("+json") || type.endsWith("+xml") ||
  ["application/json", "application/xml", "application/wasm"].includes(type)

const escapeText = (text: string): string => text.replace(/&/g, "&amp;").replace(/</g, "&lt;")

const escapeAttribute = (text: string): string => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;")

/** Raw text of a `<script>` must not close it or open a comment; Base63485 has no `<` at all. */
const rawText = (text: string, what: string): string => {
  if (/<\/script|<!--/i.test(text)) throw new Error(`${what} contains "</script" or "<!--", which would end its <script> early`)
  return text
}

/**
 * The document as text, starting with a byte order mark: in a browser the BOM
 * decides the encoding before anything else does. Throws if a script's text
 * would end its element early.
 */
export const render = (document: Document): string =>
  [
    "﻿<!DOCTYPE html>",
    `<html lang="${escapeAttribute(document.lang)}">`,
    "<head>",
    `<meta name="viewport" content="width=device-width, initial-scale=1">`,
    `<title>${escapeText(document.title)}</title>`,
    ...document.parts.map((part) =>
      `<script type="${partType}" data-path="${escapeAttribute(part.path)}" data-type="${escapeAttribute(part.type)}" ` +
      `data-encoding="${part.encoding}" data-size="${part.size}"${part.entry ? " data-entry" : ""}>` +
      `${rawText(part.data, part.path)}</script>`
    ),
    "</head>",
    "<body>",
    // In the body, so that the body exists when the game starts.
    `<script>${rawText(document.boot, "The boot script")}</script>`,
    "</body>",
    "</html>",
    ""
  ].join("\n")

/** UTF-16LE bytes of `text`. */
export const toBytes = (text: string): Uint8Array<ArrayBuffer> => {
  const bytes = new Uint8Array(text.length * 2)
  for (let i = 0; i < text.length; i++) {
    const unit = text.charCodeAt(i)
    bytes[2 * i] = unit & 0xff
    bytes[2 * i + 1] = unit >>> 8
  }
  return bytes
}
