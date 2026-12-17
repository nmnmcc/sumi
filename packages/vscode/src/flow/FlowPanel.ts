/**
 * "Sumi: Show Story Flow": a panel per project with its stories, their labels
 * and the jumps between them, in reading order from the story the command was
 * run on. Clicking a label opens it; saving a story of the project redraws.
 */
import { fileKeyOf } from "@sumi/compiler"
import type { Project } from "@sumi/compiler/project"
import { Effect, Exit, Layer, Path, Scope } from "effect"
import * as vscode from "vscode"
import { command, register, runner } from "../host/Host.ts"
import { documentOf, Projects } from "../project/Projects.ts"
import * as Flow from "./Flow.ts"
import * as Page from "./Page.ts"

interface Panel {
  readonly panel: vscode.WebviewPanel
  /** The story the flow is read from, and the flow drawn. */
  start: string
  flow: Flow.Flow
}

const strings = (): Page.Strings => ({
  title: vscode.l10n.t("Story flow"),
  empty: vscode.l10n.t("This project has no stories yet."),
  jumps: vscode.l10n.t("jumps to"),
  calls: vscode.l10n.t("calls, then comes back")
})

/** The extension host is Node, not a web page: `getTextInfo` is there in every VS Code this extension supports. */
const direction = (language: string): "ltr" | "rtl" => new Intl.Locale(language).getTextInfo().direction ?? "ltr"

export const layer = (extensionUri: vscode.Uri) =>
  Layer.effectDiscard(Effect.gen(function*() {
    const projects = yield* Projects
    const path = yield* Path.Path
    const run = yield* runner()
    const dist = vscode.Uri.joinPath(extensionUri, "dist")
    /** Open panels, by the project's tsconfig. */
    const panels = new Map<string, Panel>()
    yield* Effect.addFinalizer(() => Effect.sync(() => panels.forEach(({ panel }) => panel.dispose())))

    /** The project's flow, from its stories as the editor has them, unsaved changes included. */
    const flowOf = Effect.fnUntraced(function*(project: Project["Service"], start: string) {
      const open = new Map(vscode.workspace.textDocuments.map((document) => [document.uri.fsPath, document.getText()]))
      const files = yield* Effect.orDie(project.stories)
      const manifests = yield* Effect.forEach(
        files,
        (file) => Effect.map(Effect.orDie(project.compile(file, open.get(file))), (result) => result.manifest),
        { concurrency: 8 }
      )
      return Flow.make(manifests, start)
    })

    const reveal = Effect.fnUntraced(function*(project: Project["Service"], at: { readonly fileKey: string; readonly line: number }) {
      const file = path.join(project.options.projectRoot, project.options.storyRoot, at.fileKey)
      const document = yield* Effect.promise(() => vscode.workspace.openTextDocument(vscode.Uri.file(file)))
      const position = new vscode.Position(at.line, 0)
      yield* Effect.promise(() =>
        vscode.window.showTextDocument(document, { viewColumn: vscode.ViewColumn.One, selection: new vscode.Range(position, position) })
      )
    })

    const redraw = Effect.fnUntraced(function*(project: Project["Service"], open: Panel) {
      open.flow = yield* flowOf(project, open.start)
      yield* Effect.promise(() => open.panel.webview.postMessage(Page.update(open.flow, strings())))
    })

    const show = Effect.fnUntraced(function*(project: Project["Service"], start: string) {
      const flow = yield* flowOf(project, start)
      const panel = vscode.window.createWebviewPanel(
        "sumi.flow",
        strings().title,
        { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true },
        { enableScripts: true, localResourceRoots: [dist] }
      )
      const open: Panel = { panel, start, flow }
      panels.set(project.tsconfig, open)
      const language = vscode.env.language
      panel.webview.html = Page.page(flow, strings(), {
        script: panel.webview.asWebviewUri(vscode.Uri.joinPath(dist, "flow.js")).toString(),
        nonce: crypto.randomUUID().replaceAll("-", ""),
        language,
        direction: direction(language)
      })
      // What listens for the panel lives as long as it does.
      const scope = yield* Scope.make()
      yield* Effect.all([
        register(() =>
          panel.webview.onDidReceiveMessage((message: { readonly open?: string }) => {
            const at = message.open === undefined ? undefined : Flow.locate(open.flow, message.open)
            if (at !== undefined) void run(reveal(project, at))
          })
        ),
        register(() =>
          vscode.workspace.onDidSaveTextDocument((document) => {
            if (fileKeyOf(document.uri.fsPath, project.options)._tag === "Some") void run(redraw(project, open))
          })
        ),
        register(() =>
          panel.onDidDispose(() => {
            panels.delete(project.tsconfig)
            void run(Scope.close(scope, Exit.void))
          })
        )
      ]).pipe(Scope.provide(scope))
    })

    yield* command(
      "sumi.showFlow",
      Effect.fnUntraced(function*(uri?: vscode.Uri) {
        const story = yield* projects.story(yield* documentOf(uri))
        const open = panels.get(story.project.tsconfig)
        if (open === undefined) return yield* show(story.project, story.fileKey)
        open.start = story.fileKey
        open.panel.reveal(undefined, true)
        yield* redraw(story.project, open)
      })
    )
  }))
