/**
 * The TypeScript 7.1 content mapper protocol, as far as a Markdown story needs
 * it (`typescript/schemas/contentmapper.schema.json`): what TypeScript sends,
 * what the mapper answers, and the RPC group tying them together.
 */
import { SpanMapSegment } from "@sumi/compiler"
import { Schema } from "effect"
import { Rpc, RpcGroup } from "effect/rpc"

export const PositionEncoding = Schema.Literals(["utf-8", "utf-16"])
export type PositionEncoding = typeof PositionEncoding.Type

export const InitializeParams = Schema.Struct({
  locale: Schema.optionalKey(Schema.String),
  positionEncodings: Schema.Array(PositionEncoding)
})
export type InitializeParams = typeof InitializeParams.Type

export const InitializeResult = Schema.Struct({
  positionEncoding: PositionEncoding,
  /** Prefix of the mapper's diagnostic codes (`sumi1001`). */
  diagnosticSource: Schema.String
})
export type InitializeResult = typeof InitializeResult.Type

export const OpenProjectParams = Schema.Struct({
  /** Absolute tsconfig file name, or `""` when there is none. */
  configFileName: Schema.String,
  projectHandle: Schema.String,
  /** The `options` of the project's `contentMappers` entry. */
  options: Schema.optionalKey(Schema.Unknown),
  compilerOptions: Schema.Unknown
})
export type OpenProjectParams = typeof OpenProjectParams.Type

/** A problem with the mapper's options; `path` is relative to the options object. */
export const OptionDiagnostic = Schema.Struct({
  path: Schema.Array(Schema.Union([Schema.String, Schema.Int])),
  messageText: Schema.String,
  code: Schema.Int
})
export type OptionDiagnostic = typeof OptionDiagnostic.Type

export const OpenProjectResult = Schema.Struct({
  optionDiagnostics: Schema.optionalKey(Schema.Array(OptionDiagnostic))
})
export type OpenProjectResult = typeof OpenProjectResult.Type

export const CloseProjectParams = Schema.Struct({ projectHandle: Schema.String })

export const TransformParams = Schema.Struct({
  /** Absolute name of the Markdown file. */
  fileName: Schema.String,
  content: Schema.String,
  projectHandle: Schema.String
})
export type TransformParams = typeof TransformParams.Type

/** An error in the Markdown, in the negotiated position encoding. */
export const Diagnostic = Schema.Struct({
  messageText: Schema.String,
  start: Schema.Int,
  length: Schema.Int,
  code: Schema.Int
})

export const TransformResult = Schema.Struct({
  text: Schema.String,
  extension: Schema.Literal(".ts"),
  mappings: Schema.Array(SpanMapSegment),
  diagnostics: Schema.Array(Diagnostic)
})
export type TransformResult = typeof TransformResult.Type

export class ContentMapperRpcs extends RpcGroup.make(
  Rpc.make("initialize", { payload: InitializeParams, success: InitializeResult }),
  Rpc.make("openProject", { payload: OpenProjectParams, success: OpenProjectResult }),
  Rpc.make("closeProject", { payload: CloseProjectParams, success: Schema.Null }),
  Rpc.make("transform", { payload: TransformParams, success: TransformResult })
) {}
