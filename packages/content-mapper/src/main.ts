/** The process TypeScript starts (`typescript.contentMapper.exec`): the RPC server on stdio. */
import { NodeRuntime, NodeStdio } from "@effect/platform-node"
import { Layer, Logger } from "effect"
import { RpcServer } from "effect/rpc"
import { ContentMapperRpcs } from "./domain/Protocol.ts"
import * as LspJsonRpc from "./serialization/LspJsonRpc.ts"
import * as Handlers from "./server/handlers.ts"
import { Projects } from "./server/Projects.ts"

RpcServer.layer(ContentMapperRpcs).pipe(
  Layer.provide(Handlers.layer),
  Layer.provide(Projects.layer),
  Layer.provide(RpcServer.layerProtocolStdio()),
  Layer.provide([LspJsonRpc.layer, NodeStdio.layer]),
  // stdout carries the protocol.
  Layer.provide(Layer.succeed(Logger.LogToStderr)(true)),
  Layer.launch,
  NodeRuntime.runMain
)
