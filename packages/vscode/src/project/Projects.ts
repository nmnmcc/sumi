/**
 * Which Sumi project a file belongs to: the one configured by the nearest
 * `tsconfig.json` above it (SPEC.md 6), read with the editor's TypeScript and
 * read again when a tsconfig changes.
 */
import { fileKeyOf } from "@sumi/compiler"
import { Project } from "@sumi/compiler/project"
import { Cache, Context, Effect, FileSystem, Layer, Option, Path } from "effect"
import * as vscode from "vscode"
import { NotAStory } from "../domain/Problems.ts"
import { register, runner } from "../host/Host.ts"
import { TypeScript } from "../typescript/TypeScript.ts"

/** A story: a Markdown file in the story root of a Sumi project. */
export interface Story {
  readonly file: string
  readonly fileKey: string
  readonly project: Project["Service"]
}

export class Projects extends Context.Service<Projects, {
  /** The Sumi project of the nearest tsconfig.json above `file`, if it is one. */
  of(file: string): Effect.Effect<Option.Option<Project["Service"]>>
  /** The story the document is. */
  story(document: vscode.TextDocument): Effect.Effect<Story, NotAStory>
  /** Fires when a tsconfig changes, after which projects are read again. */
  readonly changed: vscode.Event<void>
}>()("@sumi/vscode/project/Projects") {
  static readonly layer = Layer.effect(
    Projects,
    Effect.gen(function*() {
      const typescript = yield* TypeScript
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const services = yield* Effect.context<FileSystem.FileSystem | Path.Path>()

      const read = (tsconfig: string) =>
        typescript.readConfig(tsconfig).pipe(
          Effect.flatMap((raw) => Project.fromParsed(tsconfig, raw)),
          Effect.map(Option.some),
          Effect.catchTag("ProjectError", (error) =>
            error.reason._tag === "NotConfigured"
              ? Effect.succeedNone
              : Effect.as(Effect.logWarning(error.message), Option.none())),
          Effect.catchTag("TypeScriptUnavailable", (error) => Effect.as(Effect.logError(error.message), Option.none())),
          Effect.provideContext(services)
        )
      const projects = yield* Cache.make({ lookup: read, capacity: 64 })

      const changes = yield* register(() => new vscode.EventEmitter<void>())
      const run = yield* runner()
      const reread = () => void run(Cache.invalidateAll(projects)).then(() => changes.fire())
      const watcher = yield* register(() => vscode.workspace.createFileSystemWatcher("**/tsconfig*.json"))
      yield* register(() => watcher.onDidChange(reread))
      yield* register(() => watcher.onDidCreate(reread))
      yield* register(() => watcher.onDidDelete(reread))

      const exists = (file: string) => fs.exists(file).pipe(Effect.orElseSucceed(() => false))
      const nearest = Effect.fnUntraced(function*(file: string) {
        for (let dir = path.dirname(file);; dir = path.dirname(dir)) {
          const tsconfig = path.join(dir, "tsconfig.json")
          if (yield* exists(tsconfig)) return Option.some(tsconfig)
          if (path.dirname(dir) === dir) return Option.none<string>()
        }
      })
      const of = (file: string) =>
        Effect.flatMap(nearest(file), Option.match({ onNone: () => Effect.succeedNone, onSome: (tsconfig) => Cache.get(projects, tsconfig) }))

      return Projects.of({
        of,
        story: Effect.fn("Projects.story")(function*(document: vscode.TextDocument) {
          const file = document.uri.fsPath
          const story = document.uri.scheme !== "file" ? Option.none() : Option.flatMap(
            yield* of(file),
            (project) => Option.map(fileKeyOf(file, project.options), (fileKey): Story => ({ file, fileKey, project }))
          )
          return yield* Option.match(story, { onNone: () => Effect.fail(new NotAStory({ file })), onSome: Effect.succeed })
        }),
        changed: changes.event
      })
    })
  )
}

/** The document the command is about: the given one, or the active editor's. */
export const documentOf = (uri: vscode.Uri | undefined): Effect.Effect<vscode.TextDocument, NotAStory> =>
  uri !== undefined
    ? Effect.promise(() => vscode.workspace.openTextDocument(uri))
    : Effect.fromNullishOr(vscode.window.activeTextEditor?.document).pipe(Effect.mapError(() => new NotAStory({ file: null })))
