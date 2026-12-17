/**
 * The flow panel's script, in the webview: draws each jump as a curve from
 * its label to where it goes, once the browser has laid the stories out (and
 * again when they move), and tells the extension which node was clicked.
 *
 * Positions are physical, from the layout: a story to the right is reached
 * from the right edge, one to the left from the left edge, whichever way the
 * page runs; a jump within a column loops outside it.
 */
import type { Jump } from "../Flow.ts"

declare function acquireVsCodeApi(): { postMessage(message: unknown): void }

const vscode = acquireVsCodeApi()
const main = document.querySelector("main")!
const svgNs = "http://www.w3.org/2000/svg"
let jumps: ReadonlyArray<Jump> = JSON.parse(document.getElementById("jumps")!.textContent!)

const svg = <K extends keyof SVGElementTagNameMap>(name: K, attributes: Readonly<Record<string, string>>): SVGElementTagNameMap[K] => {
  const element = document.createElementNS(svgNs, name)
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value)
  return element
}

const nodeOf = (target: string) => main.querySelector<HTMLElement>(`[data-target="${CSS.escape(target)}"]`)

const curve = (jump: Jump, origin: DOMRect): string | undefined => {
  const from = nodeOf(jump.from)
  const to = nodeOf(jump.to)
  if (from === null || to === null) return undefined
  const a = from.getBoundingClientRect()
  const b = to.getBoundingClientRect()
  const y1 = a.top + a.height / 2 - origin.top
  const y2 = b.top + b.height / 2 - origin.top
  if (b.left >= a.right || b.right <= a.left) {
    const forward = b.left >= a.right
    const x1 = (forward ? a.right : a.left) - origin.left
    const x2 = (forward ? b.left : b.right) - origin.left
    const bend = (x2 - x1) / 2
    return `M${x1},${y1} C${x1 + bend},${y1} ${x2 - bend},${y2} ${x2},${y2}`
  }
  const column = from.closest(".story")!.getBoundingClientRect()
  const edge = column.right - origin.left
  const out = edge + 24 + Math.abs(y2 - y1) / 4
  return `M${edge},${y1} C${out},${y1} ${out},${y2} ${edge},${y2}`
}

const draw = () => {
  main.querySelector(":scope > svg")?.remove()
  const origin = main.getBoundingClientRect()
  const layer = svg("svg", { width: String(main.scrollWidth), height: String(main.scrollHeight), "aria-hidden": "true" })
  const defs = svg("defs", {})
  for (const kind of ["goto", "call"] as const) {
    const marker = svg("marker", { id: kind, viewBox: "0 0 8 8", refX: "8", refY: "4", markerWidth: "8", markerHeight: "8", orient: "auto" })
    marker.append(svg("path", { d: "M0,0 L8,4 L0,8 z" }))
    defs.append(marker)
  }
  layer.append(defs)
  for (const jump of jumps) {
    const d = curve(jump, origin)
    if (d !== undefined) layer.append(svg("path", { d, class: jump.kind, "marker-end": `url(#${jump.kind})` }))
  }
  main.append(layer)
}

main.addEventListener("click", (event) => {
  const node = (event.target as Element).closest<HTMLElement>("[data-target]")
  if (node !== null) vscode.postMessage({ open: node.dataset["target"] })
})

window.addEventListener("message", (event: MessageEvent<{ readonly body: string; readonly jumps: ReadonlyArray<Jump> }>) => {
  main.innerHTML = event.data.body
  jumps = event.data.jumps
  draw()
})

new ResizeObserver(draw).observe(main)
void document.fonts.ready.then(draw)
draw()
