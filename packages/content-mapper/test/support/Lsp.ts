/**
 * A language client for `tsc --lsp --stdio`, enabling content mappers the way
 * the TypeScript extension for VS Code does (`runExternalCode`).
 */
import { NodeServices } from "@effect/platform-node"
import { Context, Deferred, Effect, Layer, MutableHashMap, Option, Queue, Schema, Stream } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import * as Fs from "node:fs"
import * as Path from "node:path"
import * as Frames from "../../src/serialization/Frames.ts"
import { tsc, uri } from "./Workspace.ts"

const Message = Schema.fromJsonString(Schema.Struct({
  id: Schema.optionalKey(Schema.Union([Schema.Number, Schema.String])),
  method: Schema.optionalKey(Schema.String),
  params: Schema.optionalKey(Schema.Unknown),
  result: Schema.optionalKey(Schema.Unknown),
  error: Schema.optionalKey(Schema.Unknown)
}))
const decodeMessage = Schema.decodeUnknownSync(Message)
const text = new TextDecoder()

export class LspError extends Schema.TaggedError<LspError>()("LspError", { method: Schema.String, error: Schema.Unknown }) {}

export interface Position {
  readonly line: number
  readonly character: number
}

export class Lsp extends Context.Service<Lsp, {
  /** Opens `file` (relative to the project) as the editor would. */
  open(file: string): Effect.Effect<void>
  request(method: string, params: unknown): Effect.Effect<unknown, LspError>
  /** A `textDocument/*` request at `position` of `file`. */
  at(method: string, file: string, position: Position, params?: object): Effect.Effect<unknown, LspError>
  /** The token types of `textDocument/semanticTokens`, by index (the server's legend). */
  readonly tokenTypes: ReadonlyArray<string>
}>()("@sumi/content-mapper/test/Lsp") {
  static readonly layer = (root: string): Layer.Layer<Lsp> =>
    Layer.effect(
      Lsp,
      Effect.gen(function*() {
        const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
        const server = yield* spawner.spawn(ChildProcess.make(tsc, ["--lsp", "--stdio"], { cwd: root })).pipe(Effect.orDie)
        const outgoing = yield* Queue.unbounded<Uint8Array>()
        yield* Stream.fromQueue(outgoing).pipe(Stream.run(server.stdin), Effect.forkScoped)
        const send = (message: object) => Queue.offer(outgoing, Frames.encode(JSON.stringify({ jsonrpc: "2.0", ...message })))

        const pending = MutableHashMap.empty<number | string, Deferred.Deferred<typeof Message.Type>>()
        const frames = Frames.makeDecoder()
        const receive = (message: typeof Message.Type) => {
          if (message.method === undefined) {
            return Option.match(MutableHashMap.get(pending, message.id ?? ""), {
              onNone: () => Effect.void,
              onSome: (done) => Deferred.succeed(done, message)
            })
          }
          // The server's own requests (configuration, registrations, progress): answer with defaults.
          if (message.id === undefined) return Effect.void
          const items = (message.params as { readonly items?: ReadonlyArray<unknown> } | undefined)?.items
          return send({ id: message.id, result: message.method === "workspace/configuration" ? (items ?? []).map(() => null) : null })
        }
        yield* server.stdout.pipe(
          Stream.runForEach((chunk) => Effect.forEach(frames(chunk), (body) => receive(decodeMessage(text.decode(body))), { discard: true })),
          Effect.forkScoped
        )

        let nextId = 0
        const request = Effect.fn("Lsp.request")(function*(method: string, params: unknown) {
          const id = ++nextId
          const done = yield* Deferred.make<typeof Message.Type>()
          MutableHashMap.set(pending, id, done)
          yield* send({ id, method, params })
          const response = yield* Deferred.await(done)
          MutableHashMap.remove(pending, id)
          if (response.error !== undefined) return yield* new LspError({ method, error: response.error })
          return response.result ?? null
        })

        const initialized = yield* request("initialize", {
          processId: process.pid,
          rootUri: uri(root, ""),
          workspaceFolders: [{ uri: uri(root, ""), name: Path.basename(root) }],
          capabilities: {
            textDocument: {
              hover: { contentFormat: ["plaintext"] },
              completion: {},
              definition: {},
              rename: { prepareSupport: true },
              diagnostic: {},
              // What VS Code announces: the server only uses the types and modifiers the client names.
              semanticTokens: {
                requests: { full: true },
                tokenTypes: ["namespace", "class", "enum", "interface", "struct", "typeParameter", "type", "parameter", "variable", "property", "enumMember", "decorator", "event", "function", "method", "macro", "label", "comment", "string", "keyword", "number", "regexp", "operator"],
                tokenModifiers: ["declaration", "definition", "readonly", "static", "deprecated", "abstract", "async", "modification", "documentation", "defaultLibrary"],
                formats: ["relative"]
              }
            },
            workspace: { configuration: true, workspaceFolders: true }
          },
          initializationOptions: { runExternalCode: true }
        }).pipe(Effect.orDie)
        yield* send({ method: "initialized", params: {} })
        yield* Effect.addFinalizer(() =>
          request("shutdown", null).pipe(Effect.andThen(send({ method: "exit" })), Effect.ignore, Effect.timeout("5 seconds"), Effect.ignore)
        )

        return Lsp.of({
          open: Effect.fn("Lsp.open")(function*(file: string) {
            yield* send({
              method: "textDocument/didOpen",
              params: { textDocument: { uri: uri(root, file), languageId: "markdown", version: 1, text: Fs.readFileSync(Path.join(root, file), "utf8") } }
            })
          }),
          request,
          at: (method, file, position, params = {}) => request(method, { textDocument: { uri: uri(root, file) }, position, ...params }),
          tokenTypes: (initialized as {
            readonly capabilities: { readonly semanticTokensProvider: { readonly legend: { readonly tokenTypes: ReadonlyArray<string> } } }
          }).capabilities.semanticTokensProvider.legend.tokenTypes
        })
      })
    ).pipe(Layer.provide(NodeServices.layer))
}
