# @sumi/content-mapper

TypeScript 7.1 的 Content Mapper：`tsc` 和编辑器把 `story/` 下的 Markdown 当作 TypeScript 模块检查。类型错误报在原文行列上，说话人可悬停、跳转，表情名可补全。链接即 import：不存在的标题或文件报在链接上，可从链接跳转到标题、从标题查找所有链接。

```jsonc
// tsconfig.json
{
  "contentMappers": [{ "package": "@sumi/content-mapper", "options": { "storyRoot": "story", "gameModule": "src/game.ts" } }]
}
```

```sh
tsc --runExternalCode --noEmit -p .
```

## 结构

```
src/
  domain/Protocol.ts        协议消息的 Schema 与 ContentMapperRpcs（RpcGroup）
  serialization/
    Frames.ts               Content-Length 分帧
    LspJsonRpc.ts           strict JSON-RPC + 分帧，作为 RpcSerialization
  server/
    Projects.ts             Service：项目句柄 → 编译选项（无效选项报在 tsconfig 上）
    handlers.ts             initialize / openProject / closeProject / transform
  main.ts                   进程入口：RpcServer + stdio（日志走 stderr）
```

## 实测结论（typescript@7.1.1-rc）

- 分帧与 LSP 相同（`Content-Length`），JSON-RPC 的 `id` 是字符串。
- span map 的段只需在生成代码中有序；在源码中顺序可以交叉，诊断和语言服务两个方向都能正确映射。源码中只有完全相同的区间可以重复，部分重叠或嵌套会让 TypeScript 丢掉整个文件（typescript-go `internal/spanmap` 的 `Validate`）。
- 起点落在未映射代码里的诊断，会被放到前一段的末尾。所以编译器给引号、语句开头这些生成代码都映射了空区间（见 SPEC.md 第 3 节）。
- 选项属性上的类型错误报在属性名上，属性名没有原文位置，所以表情名是 `express` 的参数，而不是 `{ expr }`。
- mapper 诊断在 `tsc` 中算语法错误：只要有一个，整个程序的类型错误都不报告。编辑器里两者同时显示。这是 TypeScript 的设计（mapper 诊断并入解析诊断），不是本项目的问题。Svelte、Astro、MDX、css-modules-kit 因此只用它报告解析错误。本项目照 gql.tada 的做法把链接写成 import，所以链接错误是普通类型错误，mapper 诊断只剩读不懂的 Markdown（如把外部链接当跳转）。
- 目标模块有默认导出时，缺失的导入名报 TS2614，并建议“改用默认导入”；没有默认导出时报 TS2305。所以剧本以 `story` 具名导出。
- TypeScript 不给字符串导入名（`"#约会"`）补全；模块路径有补全。
- 语言服务器另报 `TS7027`（不可达代码），跳转之后的内容会在编辑器里变灰。
- 语义标记只经 `Verbatim` 段映射回原文，`Alias` 段没有（客户端须在 capabilities 里声明标记类型与修饰符，否则服务器不返回任何标记）。所以说话人映射为 `Verbatim`。

## 测试

全部用真实的 TypeScript 7.1.1-rc，不做模拟：

- `tsc`：在 fixture 项目上运行 `tsc --runExternalCode`，断言每个错误的行列（期望值用错误所指的原文写出），以及 mapper 诊断和选项诊断。
- `lsp`：启动 `tsc --lsp --stdio`（测试里的 `Lsp` 服务是一个 Effect 写的语言客户端），断言诊断范围、悬停、跳转、补全、重命名、链接（跳转到标题、查找引用、路径补全）、语义标记（说话人与代码中的角色一样是 `property`），以及 `storyRoot` 之外的 Markdown 不受影响。
- `Frames`：任意切块下的分帧。
