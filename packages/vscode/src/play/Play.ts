/**
 * "Play from here": a lens above each label of a story (and one at the top,
 * for the start of the file) and the command `sumi.play`, which starts the
 * project's dev server if needed and opens the game there in VS Code's
 * browser. From the command palette it plays from the label the cursor is in.
 */
import { compile, type StoryManifest } from "@sumi/compiler"
import { Effect, Layer } from "effect"
import * as vscode from "vscode"
import { command, register, runner, withStatus } from "../host/Host.ts"
import { documentOf, Projects, type Story } from "../project/Projects.ts"
import { DevServers } from "./DevServers.ts"
import { playAddress, targetAt } from "./Targets.ts"

const manifestOf = (story: Story, document: vscode.TextDocument): StoryManifest =>
  compile({ fileName: story.file, source: document.getText(), options: story.project.options }).manifest

export const layer = Layer.effectDiscard(Effect.gen(function*() {
  const projects = yield* Projects
  const servers = yield* DevServers
  const run = yield* runner()

  const lenses = (document: vscode.TextDocument) =>
    projects.story(document).pipe(
      Effect.map((story) => {
        const title = `$(play) ${vscode.l10n.t("Play from here")}`
        const lens = (line: number, target: string) =>
          new vscode.CodeLens(document.lineAt(line).range, { title, command: "sumi.play", arguments: [document.uri, target] })
        const labels = manifestOf(story, document).labels.filter((label) => label.anchor !== "")
        return [lens(0, story.fileKey), ...labels.map((label) => lens(label.line, label.target))]
      }),
      Effect.orElseSucceed(() => [])
    )

  yield* register(() =>
    vscode.languages.registerCodeLensProvider({ language: "markdown", scheme: "file" }, {
      onDidChangeCodeLenses: projects.changed,
      provideCodeLenses: (document) => run(lenses(document))
    })
  )

  yield* command(
    "sumi.play",
    Effect.fnUntraced(function*(uri?: vscode.Uri, target?: string) {
      const document = yield* documentOf(uri)
      const story = yield* projects.story(document)
      const line = vscode.window.activeTextEditor?.document === document ? vscode.window.activeTextEditor.selection.active.line : 0
      const server = yield* servers.address(story.project.options.projectRoot).pipe(
        withStatus(vscode.l10n.t("Starting the dev server…"))
      )
      const address = playAddress(server, target ?? targetAt(manifestOf(story, document), line))
      yield* Effect.promise(() =>
        vscode.commands.executeCommand("simpleBrowser.api.open", vscode.Uri.parse(address.href), {
          viewColumn: vscode.ViewColumn.Beside,
          preserveFocus: true
        })
      )
    })
  )
}))
