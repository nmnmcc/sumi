/** What can go wrong for the user, each with a message written for them, in VS Code's display language. */
import { Schema } from "effect"
import * as Path from "node:path"
import * as vscode from "vscode"

/** The name of the dev server's task, which the user finds in the terminal panel. */
export const devServerTask = (root: string): string => vscode.l10n.t("dev server ({0})", Path.basename(root))

/** The command needs a story, and the file is not one (or no file is open). */
export class NotAStory extends Schema.TaggedError<NotAStory>()("NotAStory", { file: Schema.NullOr(Schema.String) }) {
  override get message(): string {
    return this.file === null
      ? vscode.l10n.t("Open a story of a Sumi project first.")
      : vscode.l10n.t("{0} is not a story of a Sumi project: it is not in the story root of a project whose tsconfig.json configures @sumi/content-mapper.", Path.basename(this.file))
  }
}

/** TypeScript's extension, which runs the language server, could not be used. */
export class TypeScriptUnavailable extends Schema.TaggedError<TypeScriptUnavailable>()("TypeScriptUnavailable", {
  cause: Schema.Defect()
}) {
  override get message(): string {
    return vscode.l10n.t("TypeScript's language server is not available: {0}", String(this.cause))
  }
}

/** The project's dev server did not come up. */
export class DevServerFailed extends Schema.TaggedError<DevServerFailed>()("DevServerFailed", {
  root: Schema.String,
  reason: Schema.Literals(["NotInstalled", "Stopped", "Silent"])
}) {
  override get message(): string {
    switch (this.reason) {
      case "NotInstalled":
        return vscode.l10n.t("Vite is not installed in {0}: add it to the project's devDependencies.", this.root)
      case "Stopped":
        return vscode.l10n.t("The dev server stopped before it was ready: see the terminal \"{0}\".", devServerTask(this.root))
      case "Silent":
        return vscode.l10n.t("The dev server did not answer within a minute: see the terminal \"{0}\".", devServerTask(this.root))
    }
  }
}
