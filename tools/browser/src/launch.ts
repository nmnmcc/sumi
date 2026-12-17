/**
 * Starts a browser with a fresh profile, holding `files`, and waits for the
 * line in which it announces its WebSocket endpoint. The process is killed
 * when the scope closes.
 */
import { Deferred, Effect, FileSystem, Option, Stream } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import { BrowserError } from "./Connection.ts"

export const launch = Effect.fnUntraced(function*(input: {
  readonly executable: string
  /** Files to put in the profile before the browser starts, by name. */
  readonly files?: Readonly<Record<string, string>>
  /** Arguments given the profile directory. */
  readonly args: (profile: string) => ReadonlyArray<string>
  /** Captures the endpoint in its first group. */
  readonly listening: RegExp
}) {
  const fs = yield* FileSystem.FileSystem
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
  const profile = yield* fs.makeTempDirectoryScoped({ prefix: "sumi-browser-" })
  for (const [name, content] of Object.entries(input.files ?? {})) yield* fs.writeFileString(`${profile}/${name}`, content)
  const handle = yield* spawner.spawn(
    ChildProcess.make(input.executable, input.args(profile), { stdin: "ignore", stdout: "ignore", forceKillAfter: "3 seconds" })
  )
  const endpoint = yield* Deferred.make<string>()
  // Read stderr to its end: a browser that cannot write its log stalls.
  yield* handle.stderr.pipe(
    Stream.decodeText(),
    Stream.splitLines,
    Stream.runForEach((line) =>
      Option.match(Option.fromNullishOr(input.listening.exec(line)?.[1]), {
        onNone: () => Effect.void,
        onSome: (url) => Deferred.succeed(endpoint, url)
      })
    ),
    Effect.ignore,
    Effect.forkScoped
  )
  return yield* Deferred.await(endpoint).pipe(
    Effect.timeoutOrElse({
      duration: "20 seconds",
      orElse: () => Effect.fail(new BrowserError({ message: `${input.executable} did not report its endpoint` }))
    })
  )
}, Effect.mapError((error) => error._tag === "BrowserError" ? error : new BrowserError({ message: error.message })))
