/** WebDriver BiDi: a page is a browsing context, and the session is the whole browser's. */
import { Effect, Ref, Schema, Stream } from "effect"
import { BrowserError, type Connection } from "./Connection.ts"
import * as Page from "./Page.ts"

const Created = Schema.Struct({ context: Schema.String })
const Evaluated = Schema.Union([
  Schema.Struct({ type: Schema.Literal("success"), result: Schema.Struct({ value: Schema.optional(Schema.String) }) }),
  Schema.Struct({ type: Schema.Literal("exception"), exceptionDetails: Schema.Struct({ text: Schema.String }) })
])
const LogEntry = Schema.Struct({
  level: Schema.String,
  text: Schema.NullOr(Schema.String),
  source: Schema.Struct({ context: Schema.optional(Schema.String) })
})

const decode = <S extends Schema.Top & { readonly DecodingServices: never }>(schema: S) => (value: unknown) =>
  Schema.decodeUnknownEffect(schema)(value).pipe(Effect.mapError((error) => new BrowserError({ message: error.message })))

/** Starts the session on a fresh connection. */
export const start = (connection: Connection) => Effect.asVoid(connection.send("session.new", { capabilities: {} }))

export const page = Effect.fnUntraced(function*(connection: Connection) {
  const { context } = yield* connection.send("browsingContext.create", { type: "tab" }).pipe(Effect.flatMap(decode(Created)))
  yield* Effect.addFinalizer(() => Effect.ignore(connection.send("browsingContext.close", { context })))

  const logged = yield* Ref.make<ReadonlyArray<string>>([])
  yield* (yield* connection.events).pipe(
    Stream.filter((event) => event.method === "log.entryAdded"),
    Stream.mapEffect((event) => decode(LogEntry)(event.params)),
    Stream.filter((entry) => entry.source.context === context),
    Stream.runForEach((entry) => Ref.update(logged, (lines) => [...lines, `${entry.level}: ${entry.text ?? ""}`])),
    Effect.forkScoped
  )
  yield* connection.send("session.subscribe", { events: ["log.entryAdded"], contexts: [context] })

  return Page.make({
    goto: (url) => Effect.asVoid(connection.send("browsingContext.navigate", { context, url, wait: "complete" })),
    evaluate: (expression) =>
      connection.send("script.evaluate", { expression: Page.asJson(expression), target: { context }, awaitPromise: true }).pipe(
        Effect.flatMap(decode(Evaluated)),
        Effect.flatMap((evaluated) =>
          evaluated.type === "success"
            ? Effect.try({ try: () => Page.fromJson(evaluated.result.value), catch: (error) => new BrowserError({ message: String(error) }) })
            : Effect.fail(new BrowserError({ message: evaluated.exceptionDetails.text }))
        )
      ),
    console: Ref.get(logged)
  })
})
