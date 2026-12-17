/** A browser tab, as the tests use it. */
import { type Duration, Effect, Schedule } from "effect"
import { BrowserError } from "./Connection.ts"

export interface Page {
  /** Navigates to `url` and waits for its load event. */
  goto(url: string): Effect.Effect<void, BrowserError>
  /** The value of `expression` in the page, awaited if a promise, through JSON. */
  evaluate(expression: string): Effect.Effect<unknown, BrowserError>
  /** Evaluates `expression` until it is truthy and returns it; fails after `timeout` (default 10 s). */
  waitFor(expression: string, timeout?: Duration.Input): Effect.Effect<unknown, BrowserError>
  /** What the page logged and threw so far, as `level: text`. */
  readonly console: Effect.Effect<ReadonlyArray<string>>
}

/** A page from the protocol's three primitives; `waitFor` polls `evaluate`. */
export const make = (page: Omit<Page, "waitFor">): Page => ({
  ...page,
  waitFor: (expression, timeout = "10 seconds") =>
    page.evaluate(expression).pipe(
      Effect.repeat({ until: Boolean, schedule: Schedule.spaced("50 millis") }),
      Effect.timeoutOrElse({
        duration: timeout,
        orElse: () =>
          Effect.flatMap(page.console, (lines) =>
            Effect.fail(new BrowserError({ message: [`Timed out waiting for ${expression}; the console:`, ...lines].join("\n") }))
          )
      })
    )
})

/** `expression`'s value as a JSON string (or `undefined`), so both protocols return plain data. */
export const asJson = (expression: string): string => `(async () => JSON.stringify(await (${expression})))()`

export const fromJson = (text: string | undefined): unknown => text === undefined ? undefined : JSON.parse(text)
