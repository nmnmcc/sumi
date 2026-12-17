/**
 * The boot script of a single-file game (SPEC.md 7.1), inlined by the build
 * after the file's parts. It makes every part reachable by URL
 * (`__sumiAsset`, which built code calls for asset URLs), names those URLs
 * for saves (`__sumiAssetNames`: a Blob URL lasts only as long as the page,
 * the part's path as long as the file), installs the styles and imports the
 * entry module.
 *
 * It imports only modules without dependencies, to stay small. If the game
 * can't start, it says so in the first of the browser's languages the
 * interface speaks.
 */
import { showCannotStart } from "@sumi/web/bootstrap"
import * as Base63485 from "../domain/Base63485.ts"
import { partType } from "../domain/HtmlFile.ts"

declare global {
  /** The URL of a part of the game file, by its build path; set by the boot script. */
  var __sumiAsset: (path: string) => string
}

const parts = new Map<string, HTMLScriptElement>()
for (const element of document.querySelectorAll<HTMLScriptElement>(`script[type="${partType}"]`)) {
  parts.set(element.dataset.path ?? "", element)
}

const typeOf = (element: HTMLScriptElement): string => element.dataset.type ?? "application/octet-stream"

const bytesOf = (element: HTMLScriptElement): Uint8Array<ArrayBuffer> =>
  Base63485.decode(element.textContent ?? "", Number(element.dataset.size)) as Uint8Array<ArrayBuffer>

const isCompressed = (element: HTMLScriptElement): boolean => element.dataset.encoding === "gzip"

const decompressed = (element: HTMLScriptElement): Promise<ArrayBuffer> =>
  new Response(new Blob([bytesOf(element)]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()

/** Blob URLs by part path, and the other way. */
const urls = new Map<string, string>()
const paths = new Map<string, string>()

const link = (path: string, url: string): string => {
  urls.set(path, url)
  paths.set(url, path)
  return url
}

// Compressed parts get their URL before the game starts (decompressing is
// asynchronous); the others when first asked for, since decoding a large
// picture or track is only worth it once it is used.
globalThis.__sumiAsset = (path) => {
  const known = urls.get(path)
  if (known !== undefined) return known
  const element = parts.get(path)
  if (element === undefined || isCompressed(element)) return path
  return link(path, URL.createObjectURL(new Blob([bytesOf(element)], { type: typeOf(element) })))
}

globalThis.__sumiAssetNames = {
  nameOf: (url) => paths.get(url) ?? url,
  urlOf: (name) => parts.has(name) ? globalThis.__sumiAsset(name) : name
}

/** Points `url()`s of a stylesheet at the parts they name, resolved against the stylesheet's own path. */
const withPartUrls = (css: string, from: string): string =>
  css.replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/g, (written, _quote: string, reference: string) => {
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(reference)) return written
    const path = decodeURI(new URL(reference, `https://part/${from}`).pathname.slice(1))
    return parts.has(path) ? `url("${globalThis.__sumiAsset(path)}")` : written
  })

const start = async (): Promise<void> => {
  const texts = new Map<string, ArrayBuffer>()
  await Promise.all([...parts].filter(([, element]) => isCompressed(element)).map(async ([path, element]) => {
    const bytes = await decompressed(element)
    texts.set(path, bytes)
    link(path, URL.createObjectURL(new Blob([bytes], { type: typeOf(element) })))
  }))
  for (const [path, element] of parts) {
    if (typeOf(element) !== "text/css") continue
    const style = document.createElement("style")
    style.textContent = withPartUrls(new TextDecoder().decode(texts.get(path) ?? bytesOf(element)), path)
    document.head.append(style)
  }
  const entry = [...parts].find(([, element]) => element.dataset.entry !== undefined)
  if (entry === undefined) throw new Error("the file has no entry module")
  await import(/* @vite-ignore */ globalThis.__sumiAsset(entry[0]))
}

start().catch((error: unknown) => {
  console.error(error)
  showCannotStart(document.body, navigator.languages, error instanceof Error ? error.message : String(error))
})
