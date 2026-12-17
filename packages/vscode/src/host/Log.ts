/**
 * The extension's log: Effect's logger writing to the "Sumi" output channel,
 * at the channel's levels, so the user can turn it up in VS Code.
 */
import { Cause, Effect, Layer, Logger } from "effect"
import * as vscode from "vscode"
import { register } from "./Host.ts"

const text = (message: unknown, cause: Cause.Cause<unknown>): string => {
  const parts = (Array.isArray(message) ? message : [message]).map((part) => typeof part === "string" ? part : String(part))
  return cause.reasons.length === 0 ? parts.join(" ") : `${parts.join(" ")}\n${Cause.pretty(cause)}`
}

export const layer = Layer.unwrap(Effect.gen(function*() {
  const channel = yield* register(() => vscode.window.createOutputChannel("Sumi", { log: true }))
  const logger = Logger.make(({ cause, logLevel, message }) => {
    const line = text(message, cause)
    switch (logLevel) {
      case "Fatal":
      case "Error":
        return channel.error(line)
      case "Warn":
        return channel.warn(line)
      case "Info":
        return channel.info(line)
      case "Debug":
        return channel.debug(line)
      default:
        return channel.trace(line)
    }
  })
  return Logger.layer([logger])
}))
