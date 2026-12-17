/** Chrome DevTools Protocol: a page is a target attached in flat mode, addressed by its session id. */
import { Effect, Fiber, Ref, Schema, Stream } from "effect"
import { BrowserError, type Connection } from "./Connection.ts"
import * as Page from "./Page.ts"

const Created = Schema.Struct({ targetId: Schema.String })
const Attached = Schema.Struct({ sessionId: Schema.String })
const Navigated = Schema.Struct({ errorText: Schema.optional(Schema.String) })
const ExceptionDetails = Schema.Struct({
  text: Schema.String,
  exception: Schema.optional(Schema.Struct({ description: Schema.optional(Schema.String) }))
})
const Evaluated = Schema.Union([
  // Thrown: `result` is then the error object.
  Schema.Struct({ exceptionDetails: ExceptionDetails }),
  Schema.Struct({ result: Schema.Struct({ value: Schema.optional(Schema.String) }) })
])
const ConsoleCalled = Schema.Struct({
  type: Schema.String,
  args: Schema.Array(Schema.Struct({ value: Schema.optional(Schema.Unknown), description: Schema.optional(Schema.String) }))
})
const ExceptionThrown = Schema.Struct({ exceptionDetails: ExceptionDetails })

const decode = <S extends Schema.Top & { readonly DecodingServices: never }>(schema: S) => (value: unknown) =>
  Schema.decodeUnknownEffect(schema)(value).pipe(Effect.mapError((error) => new BrowserError({ message: error.message })))

export const page = Effect.fnUntraced(function*(connection: Connection) {
  const { targetId } = yield* connection.send("Target.createTarget", { url: "about:blank" }).pipe(Effect.flatMap(decode(Created)))
  yield* Effect.addFinalizer(() => Effect.ignore(connection.send("Target.closeTarget", { targetId })))
  const { sessionId } = yield* connection.send("Target.attachToTarget", { targetId, flatten: true }).pipe(
    Effect.flatMap(decode(Attached))
  )
  const send = (method: string, params: object = {}) => connection.send(method, params, sessionId)
  const events = (method: string) =>
    Effect.map(connection.events, Stream.filter((event) => event.sessionId === sessionId && event.method === method))

  const logged = yield* Ref.make<ReadonlyArray<string>>([])
  const record = (line: string) => Ref.update(logged, (lines) => [...lines, line])
  yield* (yield* events("Runtime.consoleAPICalled")).pipe(
    Stream.mapEffect((event) => decode(ConsoleCalled)(event.params)),
    Stream.runForEach(({ type, args }) => record(`${type}: ${args.map((arg) => arg.description ?? String(arg.value)).join(" ")}`)),
    Effect.forkScoped
  )
  yield* (yield* events("Runtime.exceptionThrown")).pipe(
    Stream.mapEffect((event) => decode(ExceptionThrown)(event.params)),
    Stream.runForEach(({ exceptionDetails }) => record(`error: ${exceptionDetails.exception?.description ?? exceptionDetails.text}`)),
    Effect.forkScoped
  )
  yield* send("Runtime.enable")
  yield* send("Page.enable")

  return Page.make({
    goto: (url) =>
      Effect.gen(function*() {
        const loaded = yield* (yield* events("Page.loadEventFired")).pipe(Stream.runHead, Effect.forkScoped)
        const { errorText } = yield* send("Page.navigate", { url }).pipe(Effect.flatMap(decode(Navigated)))
        if (errorText !== undefined) return yield* new BrowserError({ message: `Cannot open ${url}: ${errorText}` })
        yield* Fiber.join(loaded)
      }).pipe(Effect.scoped),
    evaluate: (expression) =>
      send("Runtime.evaluate", { expression: Page.asJson(expression), awaitPromise: true, returnByValue: true }).pipe(
        Effect.flatMap(decode(Evaluated)),
        Effect.flatMap((evaluated) =>
          "exceptionDetails" in evaluated
            ? Effect.fail(new BrowserError({ message: evaluated.exceptionDetails.exception?.description ?? evaluated.exceptionDetails.text }))
            : Effect.try({ try: () => Page.fromJson(evaluated.result.value), catch: (error) => new BrowserError({ message: String(error) }) })
        )
      ),
    console: Ref.get(logged)
  })
})
