# @sumi/vite

Sumi 游戏的 Vite 插件：把 `story/` 下的 Markdown 剧本转换成 JavaScript，开发时热更新剧本，`vite build` 产出一个可以双击游玩的 HTML 文件。规格见 SPEC.md 第 7 节。

```ts
// vite.config.ts
import { sumi } from "@sumi/vite"
import { defineConfig } from "vite"

export default defineConfig({ plugins: [sumi()] })
```

```ts
// src/main.ts
import { stories, updates } from "virtual:sumi/stories"
```

- `sumi({ tsconfig?, singleFile? })`：`tsconfig` 相对 Vite 的 root，默认 `tsconfig.json`；剧本的位置等配置都从它的 `contentMappers` 读（`@sumi/compiler/project`），与 `tsc`、编辑器是同一份。`singleFile` 默认开。
- `virtual:sumi/stories`：`stories`（全部剧本，以文件路径为键）与 `updates`（开发时每次剧本热更新发出新的 `stories`）。类型声明在 `@sumi/vite/client`，放进 tsconfig 的 `types`。
- 剧本里的错误（含不存在的图片）报在 Markdown 的行列上：开发时进 Vite 的错误浮层，构建时失败。
- 热更新：改剧本只更新那个剧本，播放器回放到玩家所在的位置，页面不刷新；改 `src/` 下的代码整页刷新，刷新后回到原处。
- vitest 用同一个插件，测试可以直接 import 剧本。

## 单文件游戏

`vite build` 的产物是**一个 HTML 文件**：代码、样式、图片、音频都在里面，从 `file://` 打开就能玩。它只是程序，游戏从不改写它；存档在浏览器的 IndexedDB 里（`@sumi/web`）。

- 文件是带 BOM 的 UTF-16LE。每个构建产物是 `<head>` 里的一个 `<script type="application/x-sumi">`，内容为 **Base63485** 编码：所有能在 `<script>` 原文里原样保留的 UTF-16 码元（去掉代理区、NUL、CR 和 `<`）共 63485 个，每个码元平均存 15.94 位，体积只增加约 0.4%（base64 在 UTF-8 文件中是 33%）。文本类产物先 gzip。
- `<body>` 里约 4 KB 的引导脚本解出各部件，建立 Blob URL，以 `import()` 启动入口模块；启动失败时按玩家的语言说明原因。
- 存档记的是素材的长久名字（部件路径），而不是只在当前页面有效的 Blob URL，所以存档能在新标签页、另一个浏览器里读取。
- `public/` 里的文件以绝对路径引用时取不到，素材应从模块中引用（`new URL("bg/x.png", import.meta.url)` 或剧本里的图片）。

## 结构

```
src/
  index.ts              公开 API：sumi、SumiOptions
  plugin.ts             Vite 的钩子；每个钩子运行一个 Effect，把结果交还给 Vite
  stories/
    transform.ts        剧本 → Project.compile → Oxc 转 JS，问题定位回 Markdown，热更新
    virtual.ts          virtual:sumi/stories 与 virtual:sumi/hot
  singleFile/
    pack.ts             构建产物 → 单文件 HTML
    boot.ts             引导脚本（构建时打包、内联）
  domain/
    Base63485.ts        编码与解码
    HtmlFile.ts         HTML 文件：部件元素、UTF-16LE、gzip 的取舍
client.d.ts             virtual:sumi/stories 的类型
```

## 测试

- `file`：Base63485 的字母表、往返、任意码值序列、体积、拒绝坏输入；HTML 文件的结构、编码与 gzip 的取舍。
- `plugin`：用真实的 Vite 构建 `test/fixture` 游戏：单文件产物在真实 Chrome 与 Firefox 中从 `file://` 运行（模块、图片、样式表），损坏的文件按读者的语言说明原因；dev 服务器给出的剧本、问题的位置；在真实 Chrome 中改剧本，`updates` 收到新剧本而页面不刷新。
