/**
 * Bundles the extension into `dist/`: `extension.cjs` for VS Code's extension
 * host (CommonJS; `vscode` is VS Code's, and TypeScript is the editor's,
 * loaded through its extension) and `flow.js` for the flow panel's webview.
 * `node build.ts` builds; tests call `bundle`.
 */
import { build } from "esbuild"
import * as Path from "node:path"

export const bundle = async (root: string = import.meta.dirname): Promise<void> => {
  await Promise.all([
    build({
      entryPoints: [Path.join(root, "src/extension.ts")],
      outfile: Path.join(root, "dist/extension.cjs"),
      bundle: true,
      platform: "node",
      format: "cjs",
      target: "node22",
      external: ["vscode", "typescript", "typescript/*"],
      sourcemap: true,
      logLevel: "warning"
    }),
    build({
      entryPoints: [Path.join(root, "src/flow/webview/main.ts")],
      outfile: Path.join(root, "dist/flow.js"),
      bundle: true,
      platform: "browser",
      format: "iife",
      target: "es2022",
      logLevel: "warning"
    })
  ])
}

if (import.meta.main) await bundle()
