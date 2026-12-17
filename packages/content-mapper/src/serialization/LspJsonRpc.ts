/**
 * Strict JSON-RPC 2.0 in base-protocol frames: how TypeScript talks to a
 * content mapper over stdio.
 */
import { Layer } from "effect"
import { RpcSerialization } from "effect/rpc"
import * as Frames from "./Frames.ts"

const jsonRpc = RpcSerialization.jsonRpc({ strict: true })

export const lspJsonRpc: RpcSerialization.RpcSerialization["Service"] = RpcSerialization.RpcSerialization.of({
  ...jsonRpc,
  contentType: "application/vscode-jsonrpc; charset=utf-8",
  includesFraming: true,
  makeUnsafe: (options) => {
    const messages = jsonRpc.makeUnsafe(options)
    const frames = Frames.makeDecoder()
    return {
      decode: (chunk) => frames(chunk).flatMap((body) => messages.decode(body)),
      encode: (response) => {
        const body = messages.encode(response)
        return body === undefined ? undefined : Frames.encode(body)
      }
    }
  }
})

export const layer: Layer.Layer<RpcSerialization.RpcSerialization> = Layer.succeed(RpcSerialization.RpcSerialization)(lspJsonRpc)
