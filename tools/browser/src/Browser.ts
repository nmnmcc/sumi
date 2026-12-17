/**
 * An installed browser, started headless with a fresh profile for the life of
 * the layer: Chrome over the DevTools Protocol, Firefox over WebDriver BiDi.
 * Pages of one browser share its profile, so storage outlives a page.
 *
 * The executables are `SUMI_CHROME` / `SUMI_FIREFOX`, or the usual install
 * locations. Waiting uses the real clock: run tests with `it.live`.
 *
 * The browser reads the languages it is given, not the machine's, so that
 * what a page shows doesn't depend on where the tests run.
 */
import { Config, Context, Effect, type FileSystem, Layer, type Scope } from "effect"
import type { ChildProcessSpawner } from "effect/process"
import { Socket } from "effect/socket"
import * as Bidi from "./bidi.ts"
import * as Cdp from "./cdp.ts"
import { BrowserError, connect } from "./Connection.ts"
import { launch } from "./launch.ts"
import type { Page } from "./Page.ts"

const mac = process.platform === "darwin"

const executable = (variable: string, macPath: string, command: string) =>
  Effect.orDie(Config.String(variable).pipe(Config.withDefault(mac ? macPath : command)))

type Requirements = FileSystem.FileSystem | ChildProcessSpawner.ChildProcessSpawner

export interface BrowserOptions {
  /** The languages the browser says its user reads (`navigator.languages`), most wanted first. */
  readonly languages: ReadonlyArray<string>
}

export class Browser extends Context.Service<Browser, {
  readonly name: "chrome" | "firefox"
  /** A new tab, closed when the scope closes. */
  readonly page: Effect.Effect<Page, BrowserError, Scope.Scope>
}>()("@sumi/browser-testing/Browser") {
  static readonly chrome = (options: BrowserOptions): Layer.Layer<Browser, BrowserError, Requirements> =>
    Layer.effect(
      Browser,
      Effect.gen(function*() {
        const endpoint = yield* launch({
          executable: yield* executable("SUMI_CHROME", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "google-chrome"),
          args: (profile) => [
            "--headless=new",
            "--remote-debugging-port=0",
            `--user-data-dir=${profile}`,
            `--accept-lang=${options.languages.join(",")}`,
            "--no-first-run",
            "--no-default-browser-check",
            "about:blank"
          ],
          listening: /^DevTools listening on (ws:\/\/\S+)/
        })
        const connection = yield* connect(endpoint)
        return Browser.of({ name: "chrome", page: Cdp.page(connection) })
      })
    ).pipe(Layer.provide(Socket.layerWebSocketConstructorGlobal))

  static readonly firefox = (options: BrowserOptions): Layer.Layer<Browser, BrowserError, Requirements> =>
    Layer.effect(
      Browser,
      Effect.gen(function*() {
        const endpoint = yield* launch({
          executable: yield* executable("SUMI_FIREFOX", "/Applications/Firefox.app/Contents/MacOS/firefox", "firefox"),
          files: { "user.js": `user_pref("intl.accept_languages", ${JSON.stringify(options.languages.join(","))});\n` },
          args: (profile) => ["--headless", "--no-remote", "--profile", profile, "--remote-debugging-port=0"],
          listening: /^WebDriver BiDi listening on (ws:\/\/\S+)/
        })
        const connection = yield* connect(`${endpoint}/session`)
        yield* Bidi.start(connection)
        return Browser.of({ name: "firefox", page: Bidi.page(connection) })
      })
    ).pipe(Layer.provide(Socket.layerWebSocketConstructorGlobal))
}

export { BrowserError }
