# Sumi for VS Code

在 VS Code 里写 Sumi 视觉小说。类型检查、悬停、跳转、补全都来自 TypeScript 的语言服务器（经 Sumi 的 Content Mapper），锚点补全与改标题同步改链接来自 VS Code 自带的 Markdown 功能；这个插件补上其余的：

- **从此处试玩**：剧本开头与每个标签上方的 CodeLens（命令面板里则从光标所在的标签开始）。插件以 VS Code 任务启动项目自己的 Vite dev 服务器（同一项目只启动一个，终端里看得到输出），在旁边的 Simple Browser 里打开游戏。
- **固定行 ID**（`Sumi: Pin Line IDs`）：给没有显式 ID 的台词写入 `<!-- #id -->`，一次可撤销的编辑。
- **剧情流程图**（`Sumi: Show Story Flow`，编辑器标题栏的按钮）：各剧本按阅读顺序成列，列中是标签，跳转与调用画成两种曲线；点击打开相应位置，保存时重画。
- 剧本里的说话人与代码一样着色。

界面有 16 种语言，随 VS Code 的显示语言。

## 需要

- VS Code 1.126 以上。
- [TypeScript (Native Preview)](https://marketplace.visualstudio.com/items?itemName=TypeScriptTeam.native-preview)（`typescriptteam.native-preview`），安装本插件时会一并安装。它的 TypeScript 须是 7.1 以上：设置 `js/ts.tsdk.path` 指向项目的 `node_modules/typescript`。
- 一个 Sumi 项目：`tsconfig.json` 的 `contentMappers` 里有 `@sumi/content-mapper`，已经 `pnpm install`（试玩用项目自己的 Vite）。

只在 Sumi 项目的故事根目录里起作用，其他 Markdown 不受影响。

## 开发

```sh
pnpm build      # esbuild → dist/extension.cjs 与 dist/flow.js（流程图的页面脚本）
pnpm test
pnpm package    # → sumi-vscode-<版本>.vsix
```

```
src/
  extension.ts          activate / deactivate：一个 ManagedRuntime，每个功能一个 Layer
  host/                 命令与 Disposable 接入 Effect（作用域结束即 dispose），输出通道日志
  typescript/           TS 扩展：注册 Content Mapper，用它的 TypeScript 读 tsconfig
  project/              文件所属的 Sumi 项目（Project.fromParsed），tsconfig 变化时刷新
  play/                 CodeLens、试玩目标、dev 服务器任务
  ids/                  固定行 ID
  flow/                 Flow（纯函数：剧本、标签、跳转）、Page（HTML）、webview/main.ts（画曲线）、面板
  domain/Problems.ts    失败与给用户看的说明
l10n/, package.nls.*.json   界面与清单的翻译
```

## 测试

- `units`：试玩的目标与地址，流程图的顺序与跳转，页面的转义与 CSP；每种语言都翻译了全部文字并保留占位符。
- `webview`：在真实 Chrome 中打开流程图页面（webview 是 Chromium），从左到右与从右到左两种方向下，每条曲线都起止于标签正确一侧的中点；点击报告目标；收到更新后重画。
- `vscode`：在本机的 VS Code 中运行插件，用独立的用户目录与扩展目录（只装 TS 原生预览扩展，语言服务器为本仓库的 TypeScript），打开 demo 的副本，核对悬停、说话人着色、锚点补全与编译器的锚点一致、CodeLens、README 不受影响、固定行 ID、试玩（只启动一个 dev 服务器，Simple Browser 显示游戏）、流程图面板。VS Code 与扩展不在默认位置时，用 `SUMI_VSCODE` 与 `SUMI_NATIVE_PREVIEW` 指定。
