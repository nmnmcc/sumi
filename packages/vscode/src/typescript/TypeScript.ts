/**
 * The TypeScript the editor runs, through TypeScript's own VS Code extension
 * (`typescriptteam.native-preview`, SPEC.md 11): Markdown files are handed to
 * its language server, which maps the stories among them with the project's
 * content mapper, and tsconfigs are read with its API, so the extension sees
 * the project the editor checks.
 */
import { Context, Effect, Layer } from "effect"
import type { ExtensionAPI, TypeScriptSDK } from "typescript/vscode"
import * as vscode from "vscode"
import { TypeScriptUnavailable } from "../domain/Problems.ts"
import { register } from "../host/Host.ts"

export const extensionId = "typescriptteam.native-preview"

export class TypeScript extends Context.Service<TypeScript, {
  /** The tsconfig's JSON as the language server reads it, `extends` resolved. */
  readConfig(tsconfig: string): Effect.Effect<unknown, TypeScriptUnavailable>
}>()("@sumi/vscode/typescript/TypeScript") {
  static readonly layer = Layer.effect(
    TypeScript,
    Effect.gen(function*() {
      const attempt = <A>(f: () => PromiseLike<A>) =>
        Effect.tryPromise({ try: async () => await f(), catch: (cause) => new TypeScriptUnavailable({ cause }) })
      const extension = vscode.extensions.getExtension<ExtensionAPI>(extensionId)
      if (extension === undefined) return yield* new TypeScriptUnavailable({ cause: `${extensionId} is not installed` })
      const api = yield* attempt(() => extension.activate())
      // Measured in VS Code: without this the language server never sees a
      // Markdown file. It leaves those no project maps alone.
      yield* register(() => api.registerContentMappers("sumi", [{ extensions: [".md"] }]))

      /** The installation of the running server: at once if it is up, else when it is (after a restart, the new one). */
      const server = Effect.callback<TypeScriptSDK>((resume) => {
        // The listener runs during registration when the server is up already,
        // before `listener` is assigned: it is disposed of after, then.
        let first: TypeScriptSDK | undefined
        let listener: vscode.Disposable | undefined
        listener = api.onLanguageServerInitialized((sdk) => {
          if (first !== undefined) return
          first = sdk
          listener?.dispose()
          resume(Effect.succeed(sdk))
        })
        if (first !== undefined) listener.dispose()
        return Effect.sync(() => listener?.dispose())
      })

      return TypeScript.of({
        readConfig: Effect.fn("TypeScript.readConfig")(function*(tsconfig: string) {
          const sdk = yield* server
          const { API } = yield* attempt(() => sdk.importModule("typescript/async"))
          const connection = yield* Effect.acquireRelease(
            attempt(async () => API.fromLSPConnection({ pipe: await sdk.initializeAPIConnection() })),
            (connection) => Effect.promise(() => connection.close())
          )
          const parsed = yield* attempt(() => connection.parseConfigFile(tsconfig))
          return parsed.raw as unknown
        }, Effect.scoped)
      })
    })
  )
}
