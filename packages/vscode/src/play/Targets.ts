/** Where "play from here" starts, and the address that starts the game there. Pure. */
import type { StoryManifest } from "@sumi/compiler"

/** The label a (0-based) line is in: the last heading on or above it, else the start of the file. */
export const targetAt = (manifest: StoryManifest, line: number): string =>
  manifest.labels.findLast((label) => label.anchor !== "" && label.line <= line)?.target ?? manifest.fileKey

/** The dev server's address that starts a new game at `target`: `?start=`, which `@sumi/web`'s `run` reads. */
export const playAddress = (server: URL, target: string): URL => {
  const address = new URL(server)
  address.searchParams.set("start", target)
  return address
}
