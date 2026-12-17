/**
 * Sumi for VS Code (SPEC.md 11). Types, diagnostics, navigation and
 * completion in stories come from TypeScript's language server through the
 * project's content mapper, anchors in links from VS Code's own Markdown
 * support; this extension hands stories to that server and adds what neither
 * does: "play from here", pinning line ids and the story flow.
 *
 * The extension is one layer: everything it registers lives in the runtime's
 * scope and is disposed of with it.
 */
import { NodeServices } from "@effect/platform-node"
import { Effect, Layer, ManagedRuntime } from "effect"
import type * as vscode from "vscode"
import * as FlowPanel from "./flow/FlowPanel.ts"
import * as Log from "./host/Log.ts"
import * as PinLineIds from "./ids/PinLineIds.ts"
import { DevServers } from "./play/DevServers.ts"
import * as Play from "./play/Play.ts"
import { Projects } from "./project/Projects.ts"
import { TypeScript } from "./typescript/TypeScript.ts"

const layer = (context: vscode.ExtensionContext) =>
  Layer.mergeAll(Play.layer, PinLineIds.layer, FlowPanel.layer(context.extensionUri)).pipe(
    Layer.provide(Layer.mergeAll(Projects.layer, DevServers.layer)),
    Layer.provide(TypeScript.layer),
    Layer.provide(Log.layer),
    Layer.provide(NodeServices.layer)
  )

let runtime: ManagedRuntime.ManagedRuntime<never, unknown> | undefined

export const activate = async (context: vscode.ExtensionContext): Promise<void> => {
  runtime = ManagedRuntime.make(layer(context))
  await runtime.runPromise(Effect.void)
}

export const deactivate = (): Promise<void> | undefined => runtime?.dispose()
