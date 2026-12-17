/**
 * "Sumi: Pin Line IDs": writes each line's id into the story as
 * `<!-- #id -->` (SPEC.md 2.4), as an edit of the open document that can be
 * undone, so translations stay with their lines when the text is reworded.
 */
import { pinLineIds } from "@sumi/compiler"
import { Effect, Layer } from "effect"
import * as vscode from "vscode"
import { command, count, inform } from "../host/Host.ts"
import { documentOf, Projects } from "../project/Projects.ts"

export const layer = Layer.effectDiscard(Effect.gen(function*() {
  const projects = yield* Projects
  yield* command(
    "sumi.pinLineIds",
    Effect.fnUntraced(function*(uri?: vscode.Uri) {
      const document = yield* documentOf(uri)
      const story = yield* projects.story(document)
      const edits = pinLineIds(document.getText(), story.fileKey)
      if (edits.length === 0) return yield* inform(vscode.l10n.t("Every line ID in this story is pinned already."))
      const edit = new vscode.WorkspaceEdit()
      for (const { start, end, newText } of edits) {
        edit.replace(document.uri, new vscode.Range(document.positionAt(start), document.positionAt(end)), newText)
      }
      yield* Effect.promise(() => vscode.workspace.applyEdit(edit))
      yield* inform(vscode.l10n.t("Line IDs pinned: {0}", count(edits.length)))
    })
  )
}))
