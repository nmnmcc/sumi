# @sumi/compiler

把 Markdown 剧本编译成 TypeScript 模块，同时产出 TS 7.1 span map、source map、静态清单和诊断。`compile` 是同步纯函数，永不失败。

```
src/
  index.ts       公开 API
  compile.ts     流水线：parse → emit（纯函数；编译器没有服务）
  pin.ts         pinLineIds：给没有显式 ID 的台词写入当前的 ID（CLI 与 VS Code 插件共用）
  domain/        Data：全部是 Schema，测试会把产物逐一解码验证
    CompilerOptions.ts  选项（tsconfig contentMappers 中的配置）与路径推导
    CompileResult.ts    输入输出：CompileInput、CompileResult、SpanMapSegment、SourceMap
    Diagnostic.ts       诊断与诊断码
    StoryManifest.ts    静态清单；readingOrder（从起点沿跳转排出剧本的阅读顺序）
    Story.ts            IR：Markdown 与 TypeScript 之间的剧本（Stmt 为 TaggedUnion）
  parse/         Markdown → IR
    markdown.ts    标准 mdast（CommonMark + GFM + frontmatter），不扩展语法
    Source.ts      单个文件的解析上下文：诊断、行 ID、作者代码定位
    inline.ts      段落内部：插值文本、链接目标、说话人
    blocks.ts      块：台词、图片、代码、跳转、菜单
    document.ts    frontmatter、标题、标签
    lineIds.ts / targets.ts
  emit/          IR → 输出
    Doc.ts         生成代码即数据；render 一次性产出 code + span map + source map
    module.ts      IR → TS 模块（一个 Markdown 块一条语句）
    manifest.ts    IR → 清单
  project/       @sumi/compiler/project：编译器的 I/O 边界
    Project.ts     Service：读 tsconfig（TS 7.1 的 API）得到配置与剧本，compile 另查图片文件
```

`@sumi/compiler/project` 的 `Project` 是 Vite 插件、CLI、VS Code 插件共用的项目配置（SPEC.md 第 6 节）：`Project.layer({ tsconfig })` 自己用 `typescript/async` 解析 tsconfig（含 `extends`），`Project.fromParsed(tsconfig, raw)` 接受别处已经解析好的结果（VS Code 插件用 TS 扩展所选的 TypeScript 解析）。`typescript/async` 只在需要时才加载。

## 映射

作者代码、说话人、表情、标签和链接都映射回原文，所以 TypeScript 的错误、悬停、补全、重命名都落在 Markdown 上。链接生成 import：每个剧本把标题导出为 `"#anchor"`，链接从它指向的剧本导入，所以不存在的标题或文件由 TypeScript 报在链接上，跨文件也一样，编译器自己不检查锚点。引号和语句开头这类生成代码也映射到原文的空区间，这样从它们开始的错误不会漂到别处。规则见 SPEC.md 第 3 节，均已用真实 tsc 7.1 验证（`@sumi/content-mapper` 的测试）。`Doc.render` 守住协议的不变式：段在生成代码中有序、不相交（在源码中可以交叉），Verbatim 段两边文字相同；文字不同的段（如百分号编码的路径）改为 Atom。

## 测试

- `parse` / `diagnostics`：语法约定与诊断。
- `mappings`：span map 不变式，以及各类映射。错误在 Markdown 中的实际位置由 `@sumi/content-mapper` 用真实 tsc 与语言服务器测试。
- `domain`：编译结果与 IR 都能按各自的 Schema 解码。
- `pin`：固定后 ID、文字与行都不变；已固定的不再改动；注释落在行尾（段落、引用、选项），重复的台词、Windows 换行。
- `projectService`：`Project` 读配置、列剧本、查图片；`fromParsed` 与自己解析得到同一个项目。
- `project`：把 `test/fixtures/project` 编译成只含生成模块的输出目录（与构建产物一样，`./b.md` 由 `bundler` 解析为 `b.md.ts`），用真实 `tsc` 检查生成代码，再在 `@sumi/core` 上把每个分支跑到结局。
