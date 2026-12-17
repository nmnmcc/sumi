/**
 * The flow panel's page: each story a column of its labels, in reading order,
 * laid out by the browser; `webview/main.ts` draws the jumps between them and
 * reports clicks. Pure: the panel gives the strings, in VS Code's display
 * language, and the webview's resources.
 */
import type { Flow } from "./Flow.ts"

export interface Strings {
  readonly title: string
  readonly empty: string
  readonly jumps: string
  readonly calls: string
}

export interface Resources {
  /** The webview URI of the built `webview/main.ts`. */
  readonly script: string
  /** A fresh nonce, allowing only this page's style and script. */
  readonly nonce: string
  /** VS Code's display language, and its direction. */
  readonly language: string
  readonly direction: "ltr" | "rtl"
}

const escape = (text: string): string =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll("\"", "&quot;")

/** JSON inside `<script type="application/json">`: no `<`, so no `</script>`. */
const json = (value: unknown): string => JSON.stringify(value).replaceAll("<", "\\u003c")

const button = (target: string, text: string): string =>
  `<button type="button" data-target="${escape(target)}" dir="auto">${escape(text)}</button>`

/** The stories, for `<main>`. */
export const body = (flow: Flow, strings: Strings): string =>
  flow.stories.length === 0
    ? `<p>${escape(strings.empty)}</p>`
    : flow.stories.map((story) =>
      `<section class="story"><h2>${button(story.fileKey, story.title ?? story.fileKey)}<small>${escape(story.fileKey)}</small></h2>`
      + `<ol>${story.labels.map((label) => `<li>${button(label.target, label.name)}</li>`).join("")}</ol></section>`
    ).join("")

/** What the panel sends the page when the flow changes. */
export const update = (flow: Flow, strings: Strings) => ({ body: body(flow, strings), jumps: flow.jumps })

const css = `
:root { color-scheme: light dark; }
body { margin: 0; font-family: var(--vscode-font-family); font-size: var(--vscode-font-size); color: var(--vscode-foreground); background: var(--vscode-editor-background); }
.legend { display: flex; gap: 1.5em; margin: 0; padding: 12px 24px 0; opacity: 0.8; }
.legend span::before { content: ""; display: inline-block; inline-size: 2em; margin-inline-end: 0.5em; vertical-align: middle; border-block-start: 2px solid var(--vscode-textLink-foreground); }
.legend .call::before { border-block-start: 2px dashed var(--vscode-charts-purple); }
main { position: relative; display: flex; gap: 96px; align-items: flex-start; inline-size: max-content; padding: 24px; }
.story { min-inline-size: 10em; border: 1px solid var(--vscode-panel-border); border-radius: 6px; background: var(--vscode-sideBar-background, transparent); }
.story h2 { margin: 0; padding: 4px; font-size: 1em; border-block-end: 1px solid var(--vscode-panel-border); }
.story small { display: block; padding: 0 8px 4px; font-weight: normal; opacity: 0.7; }
.story ol { margin: 0; padding: 4px; list-style: none; }
button { all: unset; box-sizing: border-box; display: block; inline-size: 100%; padding: 4px 8px; border-radius: 4px; cursor: pointer; }
button:hover { background: var(--vscode-list-hoverBackground); }
button:focus-visible { outline: 1px solid var(--vscode-focusBorder); }
svg { position: absolute; inset: 0; overflow: visible; pointer-events: none; }
svg path { fill: none; stroke-width: 1.5; }
svg .goto { stroke: var(--vscode-textLink-foreground); }
svg .call { stroke: var(--vscode-charts-purple); stroke-dasharray: 5 4; }
svg marker path { stroke: none; }
svg #goto path { fill: var(--vscode-textLink-foreground); }
svg #call path { fill: var(--vscode-charts-purple); }
`

export const page = (flow: Flow, strings: Strings, resources: Resources): string =>
  `<!DOCTYPE html>
<html lang="${escape(resources.language)}" dir="${resources.direction}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${resources.nonce}'; script-src 'nonce-${resources.nonce}';">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(strings.title)}</title>
<style nonce="${resources.nonce}">${css}</style>
</head>
<body>
<p class="legend"><span class="goto">${escape(strings.jumps)}</span><span class="call">${escape(strings.calls)}</span></p>
<main>${body(flow, strings)}</main>
<script type="application/json" id="jumps">${json(flow.jumps)}</script>
<script nonce="${resources.nonce}" src="${escape(resources.script)}"></script>
</body>
</html>
`
