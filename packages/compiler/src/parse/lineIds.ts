/** Stable line ids: `<fileKey>:<hash>` of speaker and text, or an explicit `<!-- #id -->`. */

/** FNV-1a, 32 bit, over UTF-16 code units, in base 36. */
export const hash = (input: string): string => {
  let h = 0x811c9dc5
  for (let i = 0; i < input.length; i++) {
    h = Math.imul(h ^ input.charCodeAt(i), 0x01000193)
  }
  return (h >>> 0).toString(36)
}

/**
 * Hands out the ids of one file in document order; repeats of the same
 * speaker and text get `-2`, `-3`, ...
 */
export const allocator = (fileKey: string) => {
  const seen = new Map<string, number>()
  return (speaker: string, template: string, explicit: string | null): string => {
    const base = explicit ?? hash(`${speaker}\u0000${template}`)
    const count = (seen.get(base) ?? 0) + 1
    seen.set(base, count)
    return `${fileKey}:${count === 1 ? base : `${base}-${count}`}`
  }
}
