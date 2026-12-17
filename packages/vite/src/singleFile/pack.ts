/**
 * The files of a build → the single-file game (SPEC.md 7.1): every file a
 * part (text gzipped, everything Base63485), then the boot script.
 */
import { fileURLToPath } from "node:url"
import { constants, gzip } from "node:zlib"
import { Effect } from "effect"
import { build } from "vite"
import * as Base63485 from "../domain/Base63485.ts"
import * as HtmlFile from "../domain/HtmlFile.ts"

/** A file of the build. */
export interface Output {
  readonly path: string
  readonly bytes: Uint8Array
  /** The module the game starts from. */
  readonly entry: boolean
}

const compress = (bytes: Uint8Array) =>
  Effect.callback<Uint8Array>((resume) => {
    gzip(bytes, { level: constants.Z_BEST_COMPRESSION }, (error, result) =>
      resume(error === null ? Effect.succeed(result) : Effect.die(error)))
  })

const part = Effect.fnUntraced(function*(output: Output) {
  const type = HtmlFile.typeOf(output.path)
  const gzipped = HtmlFile.compressible(type)
  const bytes = gzipped ? yield* compress(output.bytes) : output.bytes
  return {
    path: output.path,
    type,
    encoding: gzipped ? "gzip" : "identity",
    size: bytes.length,
    data: Base63485.encode(bytes),
    entry: output.entry
  } satisfies HtmlFile.Part
})

const bootModule = fileURLToPath(new URL("./boot.ts", import.meta.url))

/** The boot script as one minified IIFE, bundled by a Vite build of its own. */
export const bootScript: Effect.Effect<string> = Effect.promise(() =>
  build({
    configFile: false,
    envFile: false,
    publicDir: false,
    logLevel: "silent",
    root: fileURLToPath(new URL(".", import.meta.url)),
    build: { write: false, minify: true, lib: { entry: bootModule, formats: ["iife"], name: "sumiBoot" } }
  })
).pipe(
  Effect.map((result) => {
    const [output] = Array.isArray(result) ? result : [result]
    if (output === undefined || !("output" in output)) throw new Error("the boot script's build produced nothing")
    return output.output[0].code.trim()
  }),
  Effect.withSpan("bootScript")
)

export const pack = Effect.fn("pack")(function*(input: {
  readonly title: string
  readonly lang: string
  readonly outputs: ReadonlyArray<Output>
}) {
  const [boot, parts] = yield* Effect.all([
    bootScript,
    Effect.forEach(input.outputs, part, { concurrency: "unbounded" })
  ], { concurrency: 2 })
  return HtmlFile.toBytes(HtmlFile.render({ title: input.title, lang: input.lang, parts, boot }))
})
