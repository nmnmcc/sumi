/**
 * The shape both CDP and WebDriver BiDi share: JSON over a WebSocket,
 * commands with ids answered by a result or an error, and events.
 */
import { Deferred, Effect, PubSub, Schema, type Scope, Stream } from "effect"
import { Socket } from "effect/socket"

export class BrowserError extends Schema.TaggedError<BrowserError>()("BrowserError", {
  message: Schema.String
}) {}

export interface Event {
  readonly method: string
  readonly params: unknown
  /** CDP: the attached target the event comes from. */
  readonly sessionId: string | undefined
}

export interface Connection {
  /** Sends a command and waits for its result. */
  send(method: string, params: object, sessionId?: string): Effect.Effect<unknown, BrowserError>
  /** Events from now on, until the scope closes. */
  readonly events: Effect.Effect<Stream.Stream<Event>, never, Scope.Scope>
}

/** A message of either protocol: a reply has an id; an event has a method. */
const Message = Schema.Struct({
  id: Schema.optional(Schema.Number),
  method: Schema.optional(Schema.String),
  params: Schema.optional(Schema.Unknown),
  result: Schema.optional(Schema.Unknown),
  // CDP: `{ code, message }`; BiDi: an error code, with `message` beside it.
  error: Schema.optional(Schema.Union([Schema.String, Schema.Struct({ message: Schema.String })])),
  message: Schema.optional(Schema.String),
  sessionId: Schema.optional(Schema.String)
})
const decodeMessage = Schema.decodeUnknownSync(Schema.fromJsonString(Message))

const errorText = ({ error, message }: typeof Message.Type): string =>
  typeof error === "string" ? `${error}: ${message ?? ""}` : error?.message ?? ""

export const connect = Effect.fnUntraced(function*(url: string) {
  const socket = yield* Socket.makeWebSocket(url)
  const writer = yield* socket.writer
  const pull = yield* Socket.readerString(socket)
  const pending = new Map<number, Deferred.Deferred<unknown, BrowserError>>()
  const events = yield* PubSub.unbounded<Event>()
  let next = 0

  const dispatch = (text: string) => {
    const message = decodeMessage(text)
    if (message.id !== undefined) {
      const reply = pending.get(message.id)
      if (reply === undefined) return Effect.void
      return message.error === undefined
        ? Deferred.succeed(reply, message.result)
        : Deferred.fail(reply, new BrowserError({ message: errorText(message) }))
    }
    return message.method === undefined
      ? Effect.void
      : PubSub.publish(events, { method: message.method, params: message.params, sessionId: message.sessionId })
  }

  yield* pull.pipe(
    Effect.flatMap((texts) => Effect.forEach(texts, dispatch, { discard: true })),
    Effect.forever,
    Effect.catch((error) =>
      Effect.forEach(pending.values(), (reply) => Deferred.fail(reply, new BrowserError({ message: error.message })))
    ),
    Effect.forkScoped
  )

  return {
    send: (method, params, sessionId) =>
      Effect.gen(function*() {
        const id = ++next
        const reply = yield* Deferred.make<unknown, BrowserError>()
        pending.set(id, reply)
        yield* writer.write(JSON.stringify({ id, method, params, ...(sessionId === undefined ? {} : { sessionId }) })).pipe(
          Effect.mapError((error) => new BrowserError({ message: error.message }))
        )
        return yield* Deferred.await(reply).pipe(Effect.ensuring(Effect.sync(() => pending.delete(id))))
      }),
    events: Effect.map(PubSub.subscribe(events), Stream.fromSubscription)
  } satisfies Connection
}, Effect.mapError((error) => new BrowserError({ message: error.message })))
