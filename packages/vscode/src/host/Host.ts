/**
 * Effect over the VS Code API. What the extension registers is a resource of
 * the scope it was registered in, so closing the extension's runtime disposes
 * of everything; VS Code's callbacks run effects with the services of the
 * layer that registered them.
 */
import { Effect, type Scope } from "effect"
import * as vscode from "vscode"

/** Registers something VS Code gives back a `Disposable` for, until the scope closes. */
export const register = <D extends vscode.Disposable>(make: () => D): Effect.Effect<D, never, Scope.Scope> =>
  Effect.acquireRelease(Effect.sync(make), (disposable) => Effect.sync(() => disposable.dispose()))

/** Runs effects from VS Code's callbacks, with the services the caller has. */
export const runner = <R = never>() => Effect.map(Effect.context<R>(), (context) => Effect.runPromiseWith(context))

/**
 * A command. Its failures are shown to the user: the errors it can fail with
 * carry a message written for them. Anything else is a bug, logged.
 */
export const command = <Args extends ReadonlyArray<unknown>, E extends { readonly message: string }, R>(
  id: string,
  run: (...args: Args) => Effect.Effect<void, E, R>
): Effect.Effect<void, never, Scope.Scope | R> =>
  Effect.gen(function*() {
    const runPromise = yield* runner<R>()
    yield* register(() =>
      vscode.commands.registerCommand(id, (...args: Args) =>
        runPromise(run(...args).pipe(
          Effect.catch((error) => Effect.sync(() => void vscode.window.showErrorMessage(error.message))),
          Effect.catchDefect((defect) => Effect.logError(`${id} failed`, defect)),
          Effect.withSpan(id)
        )))
    )
  })

/** Shows `text` in the status bar while `effect` runs. */
export const withStatus = (text: string) => <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> =>
  Effect.acquireUseRelease(
    Effect.sync(() => vscode.window.setStatusBarMessage(`$(loading~spin) ${text}`)),
    () => effect,
    (message) => Effect.sync(() => message.dispose())
  )

/** Tells the user something worth knowing, without waiting for them. */
export const inform = (text: string): Effect.Effect<void> => Effect.sync(() => void vscode.window.showInformationMessage(text))

/** A count in VS Code's display language, digits included. */
export const count = (n: number): string => new Intl.NumberFormat(vscode.env.language).format(n)
