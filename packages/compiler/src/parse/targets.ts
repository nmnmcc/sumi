/** Link and image URLs in a story, resolved against its file key. */
import * as Path from "node:path"
import { Option } from "effect"

export const isExternal = (url: string): boolean => /^[a-z][a-z\d+.-]*:/i.test(url) || url.startsWith("//")

const decode = Option.liftThrowable(decodeURIComponent)

/** A path relative to `fileKey`'s directory, as a story-root-relative key; none if it leaves the root. */
export const resolvePath = (path: string, fileKey: string): Option.Option<string> =>
  Option.flatMap(decode(path), (decoded) => {
    const resolved = Path.posix.normalize(Path.posix.join(Path.posix.dirname(fileKey), decoded))
    return resolved.startsWith("..") || Path.posix.isAbsolute(decoded) ? Option.none() : Option.some(resolved)
  })

/** The parts of a link URL, decoded, with where each sits in the URL. */
export interface Link {
  /** Canonical: `"dir/b.md#a"`, or `"dir/b.md"` for the file's first label. */
  readonly target: string
  /** `"b.md"` in `"b.md#a"`; none in `"#a"`, which is in the same file. */
  readonly path: Option.Option<{ readonly value: string; readonly length: number }>
  /** `"#a"` in `"b.md#a"`; none in `"b.md"`. */
  readonly fragment: Option.Option<{ readonly value: string; readonly offset: number; readonly length: number }>
}

/**
 * What a link in `fileKey` points to: `"#a"`, `"./b.md#a"`, `"b.md"`. None for
 * external links and links that leave the story root.
 */
export const resolveLink = (url: string, fileKey: string): Option.Option<Link> => {
  if (isExternal(url)) return Option.none()
  const hash = url.indexOf("#")
  const path = hash < 0 ? url : url.slice(0, hash)
  const key = path === "" ? Option.some(fileKey) : resolvePath(path, fileKey)
  const anchor = hash < 0 ? Option.some("") : decode(url.slice(hash + 1))
  return Option.map(Option.all([key, decode(path), anchor]), ([key, decodedPath, anchor]) => ({
    target: anchor === "" ? key : `${key}#${anchor}`,
    path: path === "" ? Option.none() : Option.some({ value: decodedPath, length: path.length }),
    fragment: hash < 0 ? Option.none() : Option.some({ value: `#${anchor}`, offset: hash, length: url.length - hash })
  }))
}
