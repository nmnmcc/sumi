/**
 * Runs inside VS Code (`--extensionTestsPath`), with the extension and
 * TypeScript's extension, on a copy of the demo: does what a writer does and
 * records what VS Code shows, for `vscode.test.ts` to check. Each step records
 * its value or its error, so one failure does not hide the rest.
 */
import * as Fs from "node:fs"
import * as Path from "node:path"
import * as vscode from "vscode"

interface Config {
  readonly project: string
  readonly results: string
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Asks again until the answer will do, for up to a minute: the language server takes a while to load a project. */
const until = async <A>(ask: () => Thenable<A>, ok: (answer: A) => boolean, what: string): Promise<A> => {
  for (let tries = 0; tries < 120; tries++) {
    const answer = await ask()
    if (ok(answer)) return answer
    await sleep(500)
  }
  throw new Error(`Gave up waiting for ${what}.`)
}

export const run = async (): Promise<void> => {
  const config: Config = JSON.parse(Fs.readFileSync(Path.join(__dirname, "suite.json"), "utf8"))
  const results: Record<string, { readonly value?: unknown; readonly error?: string }> = {}
  const step = async (name: string, f: () => Promise<unknown>) => {
    try {
      results[name] = { value: await f() }
    } catch (error) {
      results[name] = { error: error instanceof Error ? error.stack ?? error.message : String(error) }
    }
  }
  const uri = (file: string) => vscode.Uri.file(Path.join(config.project, file))
  const relative = (value: unknown) => value instanceof vscode.Uri ? Path.relative(config.project, value.fsPath) : value
  const tabs = () => vscode.window.tabGroups.all.flatMap((group) => group.tabs)
  /** How many tabs have `label`, once `count` do: tabs reach the API (and get their titles) a moment after the command that opens them. */
  const tabsWith = (label: string, count: number) =>
    until(async () => tabs().filter((tab) => tab.label === label).length, (found) => found >= count, `${count} tabs "${label}"`)

  const start = uri("story/start.md")
  const document = await vscode.workspace.openTextDocument(start)
  const editor = await vscode.window.showTextDocument(document)
  const at = (text: string, offset: number) => document.positionAt(document.getText().indexOf(text) + offset)
  const lenses = (file: vscode.Uri) =>
    vscode.commands.executeCommand<ReadonlyArray<vscode.CodeLens>>("vscode.executeCodeLensProvider", file).then((found) =>
      found.map((lens) => [lens.range.start.line, lens.command?.title, lens.command?.command, (lens.command?.arguments ?? []).map(relative)])
    )

  await step("hover", async () => {
    const hovers = await until(
      () => vscode.commands.executeCommand<ReadonlyArray<vscode.Hover>>("vscode.executeHoverProvider", start, at("$.coins", 3)),
      (found) => found.length > 0,
      "TypeScript's hover in the story"
    )
    return hovers.flatMap((hover) => hover.contents.map((content) => typeof content === "string" ? content : content.value))
  })

  await step("speakers", async () => {
    const legend = await vscode.commands.executeCommand<vscode.SemanticTokensLegend>("vscode.provideDocumentSemanticTokensLegend", start)
    const tokens = await vscode.commands.executeCommand<vscode.SemanticTokens>("vscode.provideDocumentSemanticTokens", start)
    const line = at("**阿遥**：你也在等末班车吗？", 0).line
    const found: Array<[string, string | undefined]> = []
    for (let i = 0, row = 0, column = 0; i < tokens.data.length; i += 5) {
      row += tokens.data[i]!
      column = tokens.data[i] === 0 ? column + tokens.data[i + 1]! : tokens.data[i + 1]!
      if (row === line) found.push([document.lineAt(row).text.slice(column, column + tokens.data[i + 2]!), legend.tokenTypes[tokens.data[i + 3]!]])
    }
    return found
  })

  await step("anchors", async () => {
    const list = await until(
      () => vscode.commands.executeCommand<vscode.CompletionList>("vscode.executeCompletionItemProvider", start, at("](#车来了)", 3), "#"),
      (found) => found.items.some((item) => String(typeof item.label === "string" ? item.label : item.label.label).startsWith("#")),
      "Markdown's anchor completions"
    )
    return list.items.map((item) => typeof item.label === "string" ? item.label : item.label.label).filter((label) => label.startsWith("#"))
  })

  await step("lenses", async () => lenses(start))

  await step("outside the story root", async () => {
    const readme = uri("README.md")
    await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(readme), { preview: false })
    await sleep(2000)
    return { lenses: await lenses(readme), diagnostics: vscode.languages.getDiagnostics(readme).map((d) => d.message) }
  })

  await step("pin", async () => {
    await vscode.commands.executeCommand("sumi.pinLineIds", start)
    return document.getText()
  })

  await step("play", async () => {
    await vscode.commands.executeCommand("sumi.play", start, "start.md#车来了")
    const servers = () => vscode.tasks.taskExecutions.filter((execution) => execution.task.definition.type === "sumi")
    const [server] = servers()
    if (server === undefined) throw new Error("No dev server task is running.")
    const port: number = server.task.definition["port"]
    const page = await (await fetch(`http://localhost:${port}/?start=${encodeURIComponent("start.md#车来了")}`)).text()
    // From the palette, in the label the cursor is in: the same server again.
    await vscode.window.showTextDocument(document, editor.viewColumn)
    vscode.window.activeTextEditor!.selection = new vscode.Selection(at("## 问站长", 0), at("## 问站长", 0))
    await vscode.commands.executeCommand("sumi.play")
    const running = servers().length
    // VS Code's browser names its tab after the page once the game has loaded.
    const shown = await tabsWith("末班车", 2)
    server.terminate()
    return { title: page.match(/<title>(.*?)<\/title>/)?.[1], running, shown }
  })

  await step("flow", async () => {
    await vscode.commands.executeCommand("sumi.showFlow", start)
    const panels = () => tabs().flatMap((tab) => tab.input instanceof vscode.TabInputWebview && tab.input.viewType.endsWith("sumi.flow") ? [tab.label] : [])
    await until(async () => panels(), (found) => found.length > 0, "the flow panel")
    return panels()
  })

  Fs.writeFileSync(config.results, JSON.stringify(results, null, 2))
}
