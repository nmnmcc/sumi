/**
 * `sumi()`: the Vite plugin (SPEC.md 7). Vite calls hooks with promises; each
 * hook runs one Effect from `stories/` or `singleFile/` and turns its outcome
 * into what Vite expects (code, `this.error`, `this.warn`).
 */
import { NodeServices } from "@effect/platform-node"
import { fileKeyOf } from "@sumi/compiler"
import { Project } from "@sumi/compiler/project"
import { Effect, FileSystem, Option, Path, Result } from "effect"
import type { Plugin, ResolvedConfig, Rolldown } from "vite"
import { type Output, pack } from "./singleFile/pack.ts"
import { transform } from "./stories/transform.ts"
import * as Virtual from "./stories/virtual.ts"

export interface SumiOptions {
  /** The project's tsconfig, relative to Vite's root. Default `tsconfig.json`. */
  readonly tsconfig?: string
  /** `vite build` makes one HTML file holding the whole game (SPEC.md 7.1). Default `true`. */
  readonly singleFile?: boolean
}

const run = <A, E>(effect: Effect.Effect<A, E, FileSystem.FileSystem | Path.Path>): Promise<A> =>
  Effect.runPromise(Effect.provide(effect, NodeServices.layer))

/** The stories as an `import.meta.glob` pattern from Vite's root, which must hold the story root. */
const storiesGlob = (root: string, storyRoot: string) =>
  Effect.gen(function*() {
    const path = yield* Path.Path
    const relative = path.relative(root, storyRoot)
    if (relative.startsWith("..") || path.isAbsolute(relative)) {
      return yield* Effect.fail(new Error(`The story root ${storyRoot} is outside Vite's root ${root}.`))
    }
    return relative === "" ? "/**/*.md" : `/${relative.split(path.sep).join("/")}/**/*.md`
  })

const storiesPlugin = (options: SumiOptions): Plugin => {
  let project: Project["Service"]
  let config: ResolvedConfig
  let glob: string
  const hot = () => config.command === "serve"

  return {
    name: "sumi:stories",

    async configResolved(resolved) {
      config = resolved
      const loaded = await run(Effect.gen(function*() {
        const project = yield* Effect.provide(
          Effect.service(Project),
          Project.layer({ cwd: resolved.root, ...(options.tsconfig === undefined ? {} : { tsconfig: options.tsconfig }) })
        )
        const path = yield* Path.Path
        const storyRoot = path.resolve(project.options.projectRoot, project.options.storyRoot)
        return { project, glob: yield* storiesGlob(resolved.root, storyRoot) }
      }))
      project = loaded.project
      glob = loaded.glob
    },

    resolveId: {
      filter: { id: /^virtual:sumi\/(?:stories|hot)$/ },
      handler: (id) => `\0${id}`
    },

    load: {
      filter: { id: /^\0virtual:sumi\// },
      handler: (id) =>
        id === `\0${Virtual.storiesId}` ? Virtual.storiesModule(glob, hot())
        : id === `\0${Virtual.hotId}` ? Virtual.hotModule
        : null
    },

    transform: {
      filter: { id: /\.md$/ },
      async handler(source, id) {
        if (Option.isNone(fileKeyOf(id, project.options))) return null
        const result = await run(Effect.result(
          Effect.provideService(transform({ fileName: id, source, hot: hot() }), Project, project)
        ))
        if (Result.isFailure(result)) {
          const error = result.failure
          // Only a message and a position: Vite takes an error with a `pluginCode` as already placed.
          return error._tag === "StoryInvalid" ? this.error(error.message, error.errors[0].start) : this.error(error.message)
        }
        const { code, map, warnings, pictures } = result.success
        for (const warning of warnings) this.warn(`${warning.message} (${warning.code})`, warning.start)
        for (const picture of pictures) this.addWatchFile(picture)
        return { code, map: map ?? null }
      }
    }
  }
}

/** Text of the first match of `pattern`'s group in Vite's built index.html, with entities decoded. */
const htmlText = (html: string, pattern: RegExp): string | undefined => {
  const match = pattern.exec(html)?.[1]
  return match === undefined ? undefined : match
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, decimal: string) => String.fromCodePoint(Number(decimal)))
    .replace(/&quot;/g, "\"").replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
}

const bytesOf = (output: Rolldown.OutputChunk | Rolldown.OutputAsset): Uint8Array =>
  output.type === "chunk" ? new TextEncoder().encode(output.code)
  : typeof output.source === "string" ? new TextEncoder().encode(output.source)
  : output.source

const singleFilePlugin = (): Plugin => ({
  name: "sumi:single-file",
  apply: "build",

  config: () => ({
    build: {
      // Every asset becomes a part of the file, in Base63485 rather than a base64 data URL.
      assetsInlineLimit: 0,
      cssCodeSplit: false,
      modulePreload: { polyfill: false },
      rolldownOptions: { output: { codeSplitting: false } }
    },
    experimental: {
      // Built code asks the boot script for the URL of a part.
      renderBuiltUrl: (fileName, { hostType }) =>
        hostType === "js" ? { runtime: `globalThis.__sumiAsset(${JSON.stringify(fileName)})` } : { relative: true }
    }
  }),

  generateBundle: {
    order: "post",
    async handler(_, bundle) {
      const outputs = Object.values(bundle)
      const pages = outputs.filter((output) => output.fileName.endsWith(".html"))
      const [page] = pages
      if (pages.length !== 1 || page?.type !== "asset") {
        return this.error(`A single-file build needs exactly one HTML entry; this one has ${pages.length}.`)
      }
      const html = new TextDecoder().decode(bytesOf(page))
      const files: Array<Output> = outputs
        .filter((output) => output !== page && !output.fileName.endsWith(".map"))
        .map((output) => ({ path: output.fileName, bytes: bytesOf(output), entry: output.type === "chunk" && output.isEntry }))
      const source = await run(pack({
        title: htmlText(html, /<title>([^<]*)<\/title>/i) ?? "",
        lang: htmlText(html, /<html\s[^>]*\blang="([^"]*)"/i) ?? "",
        outputs: files
      }))
      for (const fileName of Object.keys(bundle)) delete bundle[fileName]
      this.emitFile({ type: "asset", fileName: page.fileName, source })
    }
  }
})

export const sumi = (options: SumiOptions = {}): Array<Plugin> =>
  options.singleFile === false ? [storiesPlugin(options)] : [storiesPlugin(options), singleFilePlugin()]
