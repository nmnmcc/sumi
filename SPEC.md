# Sumi（墨）— 规格与跨包契约

Sumi 是一个 Web 视觉小说引擎：剧本是**几乎不扩展的 Markdown**，被编译为 **Effect 4 TypeScript**；运行时以**确定性回放**实现存档 / 回滚 / 热重载。本文件是所有包之间的契约，实现必须遵守；如需偏离，必须在本文件「变更记录」中写明原因。

## 0. 总原则

1. **Effect 是这门语言本身**，不是可选库。全栈（运行时、编译器、Content Mapper、Vite 插件、CLI、VS Code 插件、Web UI）都以 Effect 4.2.1 写成，包括其标为 unstable / experimental 的模块：`effect/ui`、`effect/cli`、`effect/rpc`、`effect/process`、`effect/persistence`、`effect/reactivity`、`effect/workflow`（可评估）、`effect/testing`。
   - 服务用 `Context.Service`，实现用 `Layer`；可复用函数用 `Effect.fn("name")` / `Effect.fnUntraced`；错误用 `Schema.TaggedError`；数据结构用 `Schema`（`Schema.Class` / `Schema.TaggedClass` / `Schema.Struct`）；资源用 `Scope`；并发用 Fiber / `Effect.race` / 中断；状态广播用 `SubscriptionRef` / `PubSub` / `Stream`。
   - **但不为用而用**：纯计算（如 Markdown → 代码生成的内部遍历）写成普通纯函数，由 Effect 服务在边界包装。判断标准：引入 Effect 是否消除了某种复杂度（错误通道、资源、并发、依赖注入、可测性）。
   - Effect API 以 `node_modules/effect/`（4.2.1）里的 `AGENTS.md`、`ai-docs/`、`src/*.ts` 为准，**不要凭 Effect 3 的记忆写代码**（例如 v4 是 `Context.Service` 而不是 `Effect.Service`/`Context.Tag`；`Effect.catch` 等名称以源码为准）。
   - **Interface / Data / Service 的划分**（以 `ai-docs` 的服务、Schema、错误示例和 `90_ui` 的项目结构为准）：
     - **Data**：一切数据都是 `Schema`（`Struct` / `TaggedUnion` / `TaggedError`），与作用在其上的纯函数一起放在 `domain/`。模块以主类型命名（`domain/Scene.ts`、`domain/Save.ts`）；`domain/` 只 import `domain/` 和第三方包。会失败的领域操作用一个 `TaggedError`，配一个带标签的 `reason` 联合（`SaveError { reason: EmptySlot | OtherGame | … }`），宿主可以用 `Effect.catchReason` 区分。
     - **Interface**：普通 TS `interface` 只用于两种情况：服务的输入，声明在服务文件里（`Line`、`MenuItem`、`EngineOptions`）；以及装着函数、生成器、Layer、类型层信息的定义（`Game`、`Character`、`CompiledStory`、`Choice`）。
     - **Service**：`Context.Service<Self, 接口>()("@sumi/<包>/<目录>/<名字>")`。接口里函数写成方法签名，实现用 `Effect.fn("服务.方法")`，`X.of({...})` 构造；实现以静态 `layer`（需要参数时为 layer 工厂）挂在类上；有默认值的配置用 `Context.Reference`。
     - 依赖单向：`domain` ← 服务 ← 使用服务的代码。不要写只包一层 `Effect.gen` 的函数，用 `Effect.fn` / `Effect.fnUntraced`。
2. **源码即产物**：所有 workspace 包直接以 `.ts` 源码导出（`"exports": "./src/index.ts"`），Node 26 原生剥离类型运行，Vite 直接消费。因此只能使用**可擦除语法**（`erasableSyntaxOnly`：不用 enum / namespace / 参数属性），相对导入带 `.ts` 后缀。VS Code 插件例外，用 esbuild 打包到 `dist/`。
3. **TypeScript 7.1**（`typescript@7.1.1-rc`，原生 Go 实现）：类型检查用 `tsc`；Markdown 的类型检查与编辑器智能提示**只**经由 TS 7.1 的 Content Mapper 协议（`packages/typescript/schemas/contentmapper.schema.json`）。
4. 先不考虑任何安全问题（剧本即可执行代码，不做沙箱）。
5. 文档 / README 用中文，代码标识符与注释用英文。
6. **不以任何语言或地区为中心**：剧本可以用任何语言写，玩家可以用任何语言读，界面语言与剧本语言各自独立；语言一律是 BCP 47 标签，判断交给平台的 `Intl`，不自己维护语言表（第 9 节）。
7. **浏览器端以 Web 平台 Baseline「广泛可用」为基线**：用平台原生的 HTML / CSS / DOM / `Intl`，不加 polyfill、厂商前缀和兼容分支（8.4）。

## 1. 仓库结构

```
packages/
  core/            @sumi/core            运行时：Story/Engine/回放/视图模型；无 DOM
  compiler/        @sumi/compiler        Markdown → Effect TS + span map + 静态清单；/project 读项目配置
  content-mapper/  @sumi/content-mapper  TS 7.1 Content Mapper（stdio JSON-RPC 服务）
  vite/            @sumi/vite            Vite 插件：编译 .md、HMR、单文件构建（格式与引导脚本）
  web/             @sumi/web             浏览器宿主：effect/ui 界面、界面语言、音频、存档
  cli/             @sumi/cli             `sumi` 命令行（effect/cli）
  vscode/          sumi-vscode           VS Code 插件
examples/demo/     完整示例游戏，也是集成测试
tools/browser/     @sumi/browser-testing 端到端测试驱动本机 Chrome（CDP）与 Firefox（WebDriver BiDi），不发布
```

每个包的 `src/` 按职责分目录，不平铺：入口文件（`index.ts` 等）在包根或目录根，其余代码进各自的目录（见 3、4.3）。

依赖已在根目录 `pnpm install` 装好。**禁止各包自行 `pnpm add/install`**（并发安装会互相破坏）；确需新依赖时在报告里说明。

测试：vitest 5 + `@effect/vitest`，测试放 `packages/<pkg>/test/*.test.ts`。在仓库根执行 `npx vitest run --project @sumi/core` 或 `cd packages/core && npx vitest run`。类型检查：`npx tsc -p packages/<pkg> --noEmit`。

## 2. 剧本语言（Markdown 方言）

解析：CommonMark + GFM + YAML frontmatter（`mdast-util-from-markdown` + `micromark-extension-gfm`/`mdast-util-gfm` + `micromark-extension-frontmatter`/`mdast-util-frontmatter`）。**不加任何语法扩展**，全部语义是对标准 mdast 的约定。

### 2.1 文件与标签

- 一个 `.md` 文件 = 一个 story 模块，**fileKey** = 相对 `storyRoot` 的 posix 路径（如 `ch1.md`、`routes/alice.md`）。
- `# 标题`（H1）= 文件标题（元数据，不是标签）。
- `##` 及更深的标题 = **标签（label）**。锚点 = `github-slugger` 对标题纯文本的 slug（与 GitHub 预览、VS Code 的 Markdown 锚点补全一致，中文保留）。文档中的每个标题按顺序各取一个 slug，标题（H1）与不是标签的标题（如引用块里的）也算在内，所以与标题同名的标签得到 `-1`；同名重复按 slugger 规则加 `-1`、`-2`。
- 第一个标签之前的内容 = **序言（preamble）**，标签名为空字符串 `""`，锚点 `""`。从文件开头进入时执行序言，然后顺序落入第一个标签。
- 标签之间**顺序贯穿（fallthrough）**：一个标签执行完且没有跳转，则进入下一个标签；文件最后一个标签结束 = 当前调用帧结束（顶层即游戏结束）。
- 跳转目标规范形：`"<fileKey>#<anchor>"`；`"<fileKey>"` 表示该文件开头（序言）。
- **链接即导入**：每个 story 模块把每个标题导出为 `"#<anchor>"`，把自身（它的第一个标签）导出为 `"#"`，值为规范形目标；链接生成一条 `import { "#anchor" as $link… } from "./ch2.md"`（同文件的 `#anchor` 从文件自身导入，`ch2.md` 不带锚点时导入 `"#"`）。所以 TypeScript 检查每个链接，跨文件也一样：标题不存在报 TS2305，文件不存在报 TS2307，都落在链接上；从链接可以跳转到标题，在标题上“查找引用”会列出所有指向它的链接。剧本代码也可以这样导入目标，例如序言里写 `import { "#结局" as 结局 } from "./end.md"`，再 `jump(结局)`。

### 2.2 块级约定

| Markdown | 语义 | 生成（示意） |
|---|---|---|
| frontmatter | 文件元数据；`cast: [爱丽丝, 我]` 额外把角色引入作用域 | `meta` 对象 |
| 普通段落 | 旁白，一段一次点击 | `yield* Sumi.narrate(Sumi.t(id, "…"))` |
| `**名字**：台词`（冒号为 `：` 或 `:`，紧跟在开头 strong 之后） | 对话 | `yield* Sumi.say(game.cast.爱丽丝, Sumi.t(id, "…"))` |
| `**名字**（表情）：台词` / `**名字**(表情):` | 带表情的对话，若角色在场则切换立绘 | `yield* Sumi.say(yield* Sumi.express(game.cast.爱丽丝, "难过"), …)` |
| 名字不是合法 JS 标识符（如 `？？？`） | 匿名说话人 | `Sumi.speaker("？？？")` |
| 仅含一张图片的段落 `![alt](path "title")` | title 缺省或 `bg`→背景；`cg`→CG；其他 title 给 warning | 相对路径：`yield* Sumi.bg(Sumi.asset(new URL("path", import.meta.url).href))`；绝对路径 / URL 原样 |
| 仅含行内代码的段落 `` `expr` `` | 执行一条表达式：Effect 则执行；`goto()`/`end()` 的结果则跳转；其他值忽略 | `yield* Sumi.run(expr)` |
| ` ```ts ` / ` ```typescript ` 代码块 | 逐字插入到当前标签生成器函数体；在序言里则插到**模块顶层**（可写 import、helper） | 原样 |
| 其他语言的代码块、HTML 块、链接定义 | 忽略（编剧备注） | — |
| 表格、脚注等其他块 | 忽略并给 warning | — |
| 仅含一个链接的段落 `[文字](#anchor)` / `[文字](./ch2.md#anchor)` | 跳转；链接 title 为 `call` 时为调用（会返回） | 模块顶部 `import { "#anchor" as $link12 } from "./ch2.md"`，此处 `return Sumi.goto($link12)` / `yield* Sumi.call($link12)` |
| 列表且每一项都以链接开头 | 选项菜单 | 见 2.3 |
| `---`（thematicBreak） | 清屏（清空文本框/NVL 页） | `yield* Sumi.clear()` |
| `> 引用` 中的段落 | 旁白，variant `quote`（内心独白等，UI 自定样式） | `Sumi.narrate(t, { variant: "quote" })` |
| 段落内 HTML 注释 `<!-- #line-id -->` | 显式行 ID | — |
| 其他 HTML 注释 | 忽略 | — |

段落内的行内格式：`**strong**`、`*em*` 保留为纯文本（MVP 去掉标记）；**段落内的行内代码 = 插值**，`你有 `$.money` 元` → `Sumi.t(id, "你有 {0} 元", [$.money])`（数字按玩家的语言格式化，见 9.1）。软换行保留为 `\n`。

对话的冒号与表情的括号可以写成全角 `：（）`：它们与 `:()` 是同一标点的两种宽度（NFKC 下相同），不是某种语言的别名。方言里其余的词（prelude 的名字、`bg`/`cg`、`call`、立绘位置）是代码，不随剧本的语言变。

### 2.3 选项菜单

```markdown
- [借给她](#借作业)
- [不借](#拒绝)
- [请她吃饭](#约会) `$.money >= 100`
- [先聊聊](#)
  **爱丽丝**：好啊。
```

- 每项第一个子节点（段落）必须以链接开头；链接文字 = 选项文字。
- 链接后的行内代码 = 可用条件（`false` 时选项禁用）。
- 链接目标非空 → 选中后 `return Sumi.goto(target)`；链接 title 为 `call` → `yield* Sumi.call(target)` 后继续。`target` 是该链接的导入（见 2.1）。
- 目标为 `#`（空锚点）→ 内联分支：执行该项的嵌套块，然后继续菜单之后的内容。
- 菜单前一段文字仍显示在文本框中（Ren'Py 风格）。
- 列表项第一行之后紧接的缩进行（不空行）也属于该项的嵌套内容（Markdown 会把它读成同一段落，编译器在第一个换行处拆开）。
- 生成（每项内容是一个生成器，与标签体同构；一项的文字、条件、内容与去向在一处，没有需要与选项对齐的下标）：

```ts
yield* Sumi.menu([
  Sumi.choice(Sumi.t(id, "借给她"), {}, function*() {
    return Sumi.goto($link263)        // import { "#借作业" as $link263 } from "./ch1.md"
  }),
  Sumi.choice(Sumi.t(id, "请她吃饭"), { enabled: $.money >= 100 }, function*() {
    return Sumi.goto($link278)
  }),
  Sumi.choice(Sumi.t(id, "先聊聊"), {}, function*() {
    yield* Sumi.say(game.cast.爱丽丝, Sumi.t(id, "好啊。"))
  }),
])
```

### 2.4 行 ID

- 每个可显示文本（旁白、台词、选项文字）都有行 ID：`<fileKey>:<hash>`，`hash` = FNV-1a 32 位（UTF-16 码元）对 `speaker + "\u0000" + 模板` 的 base36。speaker 对旁白/引用为空串，对选项为 `"\u0001choice"`；模板中插值写作 `{n}`。同文件内重复加 `-2`、`-3`。
- 段落内 `<!-- #xxx -->` 显式指定 → `<fileKey>:xxx`。
- 行 ID 只用于翻译、语音（`voice/<lineId>.ogg` 约定）、已读标记；**存档不依赖行 ID**（依赖步数）。
- 台词之外显示给玩家的文字也有 ID：游戏标题 `game:title`、角色名 `cast:<角色键>`、匿名说话人 `speaker:<名字>`（9.1）。它们不含 `.md`，不会与行 ID 相撞。

### 2.5 作用域（生成代码里作者可直接使用的名字）

- `$`：当前游戏状态，类型 `Types.DeepMutable<State>`，可以直接改（`$.love += 1`）。
- `game`：游戏模块的默认导出。
- 角色：frontmatter `cast: [爱丽丝, 我]` 列出的名字 → `const { 爱丽丝, 我 } = game.cast`（名字须是合法标识符，且不得与保留名冲突）。对话里的说话人**不需要**列出：它们生成为 `game.cast.爱丽丝`，不在 cast 里就是类型错误（报在说话人名字上）。
- 前奏（prelude）：`@sumi/core/names` 的 `PRELUDE_NAMES`（`show hide bg cg bgm sfx voice wait transition clear goto call jump end`）。生成代码只 import 作者代码中实际用到的那些，这样项目开启 `noUnusedLocals` 时剧本也能通过。生成代码自身一律用 `Sumi.*` 限定名，不受作者同名变量影响。
- 生成代码在模块顶层另占用 `$story`、`$file`、`$label<n>`、`$link<n>`（剧本、目标、链接的导入，见 3.1）。作者代码不要声明以 `$` 开头的顶层名字。
- 剧本代码在读档、回滚时会重放，需要随机就用 `Sumi.random`（基于 Effect `Random` 服务，回放可复现）；`Math.random`、`Date.now` 这类调用在重放时会得到不同的结果。编译器**不**检测这类写法：静态检测靠猜，不可靠。

## 3. 编译器契约（@sumi/compiler）

```ts
// Schema 定义（src/model/），以下为形状
CompilerOptions = {
  projectRoot: string          // 绝对路径（tsconfig 所在目录 / vite root）
  storyRoot: string            // 相对 projectRoot，默认 "story"
  gameModule: string           // 相对 projectRoot，默认 "src/game.ts"；生成代码以相对路径 import 它
  runtimeModule: string        // 默认 "@sumi/core/story"
}
ProjectOptions = CompilerOptions 去掉 projectRoot   // 即 tsconfig contentMappers[].options
compile(input: { fileName: string /*绝对路径*/; source: string; options: CompilerOptions }) -> CompileResult
CompileResult = {
  code: string                         // 虚拟 TS 模块源码
  mappings: SpanMapSegment[]           // TS 7.1 span map 元组，UTF-16 偏移
  diagnostics: Diagnostic[]            // { code, category: "error"|"warning", messageText, start, length }，原文 UTF-16 偏移
  manifest: StoryManifest
  sourceMap: EncodedSourceMap          // v3，sources = [md 文件名]，含 sourcesContent
}
StoryManifest = {
  fileKey, title: string | null, meta,
  labels: [{ name, anchor, target, start, line }],
  lines:  [{ id, label /*target*/, kind: "say"|"narrate"|"quote"|"choice",
             speaker: { name, cast /*是否 game.cast 的键；否则是 **???** 这样的匿名说话人*/ } | null,
             expr, text /*模板*/, start, line }],
  jumps:  [{ from /*target*/, target, kind: "goto"|"call", start, length, line }],
  assets: [{ kind: "bg"|"cg", url, path /*相对 storyRoot；URL/绝对路径为 null*/, start, line }],
}
```

- `compile` 是**同步纯函数**，永不失败：错误以 diagnostics 返回，仍尽力产出代码。不包装成 Effect 服务：调用方（Content Mapper 的 RPC handler、Vite 插件、CLI）本身都在 Effect 里，直接调用即可。
- 包结构：`domain/`（`CompilerOptions`、`CompileResult`（含 `CompileInput`、`SpanMapSegment`、`SourceMap`）、`Diagnostic`、`StoryManifest`、`Story`（IR，`Stmt` 为 `Schema.TaggedUnion`）——全部是 Schema，测试会把产物逐一解码验证）、`parse/`（Markdown → IR，只读标准 mdast）、`emit/`（IR → 代码 / 清单；`Doc` 把生成代码表示为数据，`render` 一次性产出 code、span map、source map）、`compile.ts`。编译器没有服务：它是纯计算。
- **映射规则**（直接决定 VS Code 里的体验；全部由 `@sumi/content-mapper` 的测试用真实 `tsc` 7.1.1-rc 及其语言服务器验证）：
  - 作者 TS（代码块、行内代码、插值、菜单条件）→ `Verbatim(0)`，全部 features。
  - 说话人 → `game.cast.<名字>` 中的标识符：`Verbatim`（悬停、跳转到 `src/game.ts` 中的角色定义；两边文字相同，而 TypeScript 的语义着色只经过 Verbatim 段，所以说话人像代码一样着色，见 11）；frontmatter `cast` 中的名字 → 解构里的标识符：`Alias(2)`。
  - 表情名 → 字符串字面量的内容：`Verbatim`（字面量内可补全表情名）；两个引号各映射到表情名边缘的空区间（`Atom`，features 0），所以对整个字面量的类型错误恰好覆盖表情名。需要转义时整个字面量为 `Atom`。表情必须是 `express` 的**参数**：TypeScript 把 `{ expr: "x" }` 这类选项属性的错误报在属性名上，而属性名在 Markdown 中没有对应位置。
  - 标签键 → 标题文字：`Atom(1)`，features 0（标签级类型错误，如用了游戏未提供的服务，TypeScript 报在标签键上）。
  - 链接 → 一条 import（见 2.1）。锚点（`#约会`）→ 导入名字面量的内容，路径（`./routes/b.md`）→ 模块说明符的内容，都是 `Verbatim`；引号与表情名一样映射到边缘的空区间，所以 TS2305 恰好覆盖锚点，TS2307 恰好覆盖路径。链接没写 `./` 时，生成代码补上的 `./` 不映射。features：锚点给悬停、定义、引用、高亮，路径另加补全（路径里可补全文件名）；都不给重命名，因为锚点是标题的 slug，TypeScript 改不对。
  - 标题 → 它的导出绑定（`const $label2 = "ch1.md#约会"` 中的 `$label2`）：`Alias(2)`，features 同锚点。于是从链接跳转到定义会落在标题上，标题上的“查找引用”会列出所有链接（去掉这个映射，这两项测试都会失败）。
  - 跳转语句里的绑定（`Sumi.goto($link12)`）不映射：要映射就得对应整个链接，而整个链接包含锚点段和路径段，构成嵌套，违反下面的规则。
  - 每条语句开头未映射的生成代码（`yield* Sumi.run(` 等）映射到该语句源码起点的空区间（`Atom`，features 0），所以覆盖整条语句的诊断（如跳转之后的不可达代码）从对应的 Markdown 块开始。
  - 段在**生成代码中**有序且不相交，并落在两份文本之内。在源码中的规则以 typescript-go `internal/spanmap` 的 `Validate` 为准：按源码起点排序后，**完全相同**的区间可以重复，不同的区间不能部分重叠或嵌套；顺序可以与生成代码交叉。违反时 TypeScript 把整个文件换成空模块并在文件开头报错，所以编译器测试逐条按这条规则检查。空区间（引号、语句开头）落在别的区间的边缘，是合法的。两边文字不一致的 Verbatim 段（百分号编码的路径、带转义的链接）由 `render` 改为 `Atom`，错误仍落在原文上。
  - features 是 typescript-go `spanmap.Feature` 的位掩码，`SpanMapFeature` 给出用到的几位（Hover 1、Completion 4、Definition 8、References 64、DocumentHighlights 128）。
- 诊断码 `1000–1999`（`Codes`），`diagnosticSource` = `"sumi"`。Content Mapper 只上报 error 级别（协议中的 mapper 诊断没有级别）；warning 留给 CLI。
- 注意：`tsc` 把 Content Mapper 的诊断当作语法错误，**只要有一个，整个程序的类型错误都不会报告**（编辑器里两者同时显示）。这是设计如此：typescript-go 把 mapper 诊断并入文件的解析诊断（`internal/contentmapper/transform.go`），`getDiagnosticsOfProgram` 只在没有语法诊断时才取选项、全局与语义诊断（注释原文 "Per-file content mapper failures are syntactic diagnostics"）。其他 content mapper 的做法：
  - Svelte、Astro、MDX、css-modules-kit 只把**解析错误**作为 mapper 诊断（只取 error 级别），其余检查都写进生成的 TypeScript，由 TypeScript 作为语义错误报告。Svelte 在解析失败时还用 `diagnosticDirectives` 压掉脚本里的类型错误，因为那些只是猜测。
  - gql.tada 把 GraphQL 校验（未知片段、未知字段）也作为 mapper 诊断，接受被压住的代价；跨文件引用则生成真实的 `import`，并用 Alias 映射到原文，于是引用不存在的片段或文件就是普通的类型错误，还能跳转到定义。
  - 本项目照此：mapper 诊断只报 Markdown 本身读不懂、或不能作为剧本的内容，例如外部链接当跳转、菜单项缺链接、frontmatter 无效；链接写成 import（见 2.1），由类型检查发现，不会压住别的错误。编译器自己不检查锚点。
- 还导出 `parse`（Markdown → IR）、`Story`（IR 命名空间，含 `targets`、`statements`）、`lineHash`、`pinLineIds`（见 9），供 CLI 与 VS Code 插件使用；子路径 `@sumi/compiler/project` 见第 6 节。

### 3.1 生成模块形状（编译器 ↔ 运行时契约）

```ts
// 由 story/ch1.md 生成（以 packages/compiler/test 的快照与端到端测试为准）
import * as Sumi from "@sumi/core/story"
import { show, end } from "@sumi/core/story"      // 只含用到的 prelude 名字
import game from "../src/game.ts"
import { "#借作业" as $link263 } from "./ch1.md"   // 每个链接一条（见 2.1）
import { "#start" as $link333 } from "./routes/b.md"
const { 爱丽丝 } = game.cast                       // frontmatter cast
// ← 序言中的 ts 代码块（模块顶层）

const $file = "ch1.md"                            // 本文件中的目标，规范形
const $label0 = "ch1.md#清晨"                      // $label0 映射到标题“清晨”
const $label1 = "ch1.md#借作业"

const $story = Sumi.story(game, {
  fileKey: "ch1.md",
  meta: { /* frontmatter */ },
  anchors: ["清晨", "借作业"],                      // 文档顺序 = 贯穿顺序
  labels: {
    "清晨": function*($) {
      yield* Sumi.bg(Sumi.asset(new URL("bg/classroom.png", import.meta.url).href))
      yield* Sumi.run(show(爱丽丝, "微笑", "left"))
      yield* Sumi.say(game.cast.爱丽丝, Sumi.t("ch1.md:uvdb0j", "早上好！"))
      yield* Sumi.say(yield* Sumi.express(game.cast.爱丽丝, "难过"), Sumi.t("ch1.md:money", "你有 {0} 元。", [$.money]))
      yield* Sumi.menu([ /* 见 2.3 */ ])
      return Sumi.goto($link263)
    },
    "借作业": function*() { /* 不用 $ 时不声明参数 */ },
  },
})

export {
  $story as story,
  $file as "#",
  $label0 as "#清晨",
  $label1 as "#借作业",
}
```

- `labels` 以**锚点**为键（同名标题只有锚点唯一）；`anchors` 给出顺序（形如整数的键会被 JavaScript 重排，所以不能依赖对象键序）。
- 标签体是生成器函数：`($: DeepMutable<State>) => Generator<Effect<unknown, unknown, Director | R>, Next | void>`，`R` 是游戏 `layer` 提供的服务。返回 `Next` 跳转，`void` 贯穿。
- `game` 模块默认导出 `defineGame(...)` 的结果。
- story 模块**没有默认导出**，剧本以 `story` 导出。模块有默认导出时，TypeScript 对缺失的标题报 TS2614，并建议“改用默认导入”（typescript-go `errorNoModuleMemberSymbol`），会误导作者；没有默认导出时报 TS2305：`Module '"./start.md"' has no exported member '"#没有"'`。
- story 模块之间互相导入，包括导入自身，会成环。这没有问题：目标只在标签体里（运行时）读取，模块求值时不读。
- 导入名是字符串（`"#约会"`），需要 tsconfig 的 `module` 为 `es2022`、`esnext`、`node16`、`nodenext` 或 `preserve`。`es2020` 报 TS18057；TypeScript 7 已不接受 `commonjs`（TS5108）。以上均用 tsc 7.1.1-rc 实测。
- 链接导入的是 Markdown 路径 `./b.md`。经 Content Mapper 时，`.md` 本身就是模块，任何 `moduleResolution` 都能解析。把生成代码写成磁盘上的 `b.md.ts`（构建产物、编译器的端到端测试）时，打包器会把 `./b.md` 解析为 `b.md.ts`，TypeScript 的 `moduleResolution: "bundler"` 也会，`nodenext` 不会（实测）。

## 4. 运行时契约（@sumi/core）

### 4.1 作者 API

```ts
defineCharacter({ name: string, color?: string, sprites?: Record<Expr, url | null>, defaultExpr?: Expr })
defineGame({
  id: string, title: string,
  locale: string,                      // 剧本原文的语言，BCP 47（"zh-Hans"、"ja"、"ar-SA"……），规范化后保存；不合法时抛 RangeError
  state: Schema.Codec<State, Json>,   // 游戏状态 Schema（必须可编码为 JSON）
  initial: State,
  cast: { 爱丽丝: defineCharacter(...), ... },
  start: "<fileKey>#<anchor>" | "<fileKey>",
  settings?: Partial<Settings>,        // textSpeed、autoDelayMs、transitionMs、backlogSize、maxCheckpoints……
  layer?: Layer<R>,                    // 插件：剧本代码可以使用的额外服务
})
```

`@sumi/core/story`（生成代码与编剧代码使用）：`story`、`cast`、`t`、`speaker`、`asset`、`say(who, text, { expr? })`、`express(who, expr)`（返回该角色，可直接作为 `say` 的说话人）、`narrate(text, { variant? })`、`choice(text, { enabled? }, body?)`、`menu(choices)`（显示菜单、运行所选项的 body、返回下标；body 返回 `goto()` 即离开标签）、`run`、`random(min, max)`，以及 prelude：`show(char, expr?, at?)`、`hide(char)`、`bg`/`cg(url | null, { transition?, durationMs? })`、`bgm(url | null, { volume? })`、`sfx(url)`、`voice(url)`、`wait(duration)`、`transition(kind, ms?)`、`clear()`、`goto(target)`、`end()`、`call(target)`、`jump(target)`。`expr` 的类型受角色 `sprites` 的键约束；`at` 接受 `"left"|"center"|"right"|number(0..1)`：舞台（画面）上的物理位置，从右到左的语言不镜像舞台。

### 4.2 执行模型（确定性回放）

- **驱动循环（trampoline）**：标签函数返回 `Next`（`Goto(target)` / `End`）或 `void`（贯穿）。驱动循环解析目标、调用下一个标签。`call` 在当前标签内嵌套运行一个子驱动循环，直至该调用链结束后返回。
- **状态 = 纯数据**：`GameState`（`$`，按 State Schema 编码）、`StageState`（背景/立绘/CG/BGM/文本框内容）、调用深度。
- **检查点**：顶层（调用深度 0）每进入一个标签时，记录 `Checkpoint { target, state, stage, rngSeed, stepAtEntry }`（Schema 编码）。
- **输入日志**：自检查点起的玩家输入 `Advance | Choose(index)`；每个等待输入点 = 一步（step）。
- **存档** = `SaveData { version: 2, gameId, checkpoint, inputs, step, timestamp, preview }`（Schema，带版本号以便迁移）。`preview` 是语言中立的 `Text`，列出存档时按当前语言格式化（9.1）。检查点里的画面带着背景、CG、立绘、音乐的地址，而有的宿主的地址只在当前页面有效（单文件游戏的 Blob URL，7.1）：宿主给 `EngineOptions.assets: AssetNames { nameOf(url), urlOf(name) }`，存档时把地址换成长久的名字，读档时换回当前页面的地址（`Scene.mapSources`）。不给时原样保存：开发服务器与普通部署的地址本身就是长久的。
- **读档 / 回滚 / 热重载 / 测试复现** 都是：恢复检查点 → 以“回放模式”（不计时、不播动画、输入取自日志）重跑标签函数到目标步数 → 切回正常模式。回滚超过当前检查点时使用更早的检查点（保留检查点历史）。热重载时若日志与新代码不一致（选项不存在等），停在分歧点并发出事件。
- 跳过 / 自动模式：通过中断等待 fiber 实现；所有动画与打字机效果都是可中断的 Effect（`Effect.sleep` 走 Effect `Clock`，测试用 `TestClock`）。
- 随机数：`Sumi.random` 基于 Effect `Random` 服务，种子存入检查点。

### 4.3 服务与包结构

- `Director`（`@sumi/core/story/Director`）：剧本代码唯一依赖的服务（`update`、`present`、`line`、`menu`、`emit`、`call`、`settings`）；由 `engine/Session.ts` 为每次运行实现，实时游玩、回放、测试共用同一份剧本代码。剧本代码不接触语言：它产出 `Text`，由引擎格式化（9.1）。
- `Engine`（`@sumi/core/engine/Engine`）：`Engine.layer(game, stories, { seed?, settings?, language?, instant? })`（`instant`：演出不花时间，台词整句显示，转场与 `wait()` 立即结束，给没有画面的运行：测试、CLI），需要 `effect/persistence` 的 `KeyValueStore`（浏览器用 `BrowserKeyValueStore`，测试用 `KeyValueStore.layerMemory`），不另设 SaveStore 服务。形状：`view: Stream<ViewModel>`、`current`、`events: Stream<StoryEvent>`，意图 `start(target?)`、`advance`、`choose(i)`、`rollback(steps?)`、`setMode`、`configure(settings)`、`setLanguage(language)`（`Language { locale, translation }`，之后一切按它显示）、`snapshot`、`restore(save)`、`save(slot)`、`load(slot)`、`saves`、`reload(stories)`，均为 Effect。存档相关操作失败为 `SaveError { reason: NothingToSave | EmptySlot | OtherGame | StorageFailed }`；剧本运行失败为 `StoryError { reason: UnknownTarget | LabelFailed | StateMismatch }`，以 `phase: "error"` 显示在视图模型里（剧本代码里的 `throw` 也算 `LabelFailed`）。
- `@sumi/core/testing`：`layer(game, stories, options?)`（种子 1、`instant`、内存存储）、`settled`、`play(["advance", 2, …])`、`explore(stories, { maxDepth?, maxSteps? })` → 结局数、失败、已访问 / 未访问标签。
- 包结构：`domain/`（Data：`Scene`、`View`、`Save`、`Timeline`、`Story`、`StoryIndex`、`StoryEvent`、`Text`、`Settings`、`Character`、`Game`）← `story/`（`@sumi/core/story`：`Director` 服务、prelude、剧本 API）← `engine/`（`Engine` 服务及其实现 `Session`）← `testing/`，依赖只能自下而上。

### 4.4 视图模型（core ↔ web 契约，Schema 定义）

```ts
// 引擎内部的状态只含语言中立的 Text；ViewModel 是它按当前语言格式化的结果，所有字符串都是 locale 的语言
ViewModel = {
  locale: string,                      // 下面所有剧本文字的语言（BCP 47）
  title: string,                       // 游戏标题
  phase: "idle" | "running" | "waitAdvance" | "waitChoice" | "ended" | "error",
  mode: "normal" | "skip" | "auto",
  stage: {
    bg: { src: string } | null,
    cg: { src: string } | null,
    sprites: Array<{ id: string; name: string /* 角色名：立绘的替代文字 */; src: string | null; expr: string | null; at: number; z: number }>,
    bgm: { src: string; volume: number } | null,
    transition: { kind: "none" | "fade" | "dissolve"; durationMs: number; key: number },
  },
  textbox: Line & { revealed: number /* 打字机显示到的 UTF-16 偏移，总在字素边界上 */ } | null,
  menu: { choices: Array<{ text: string; enabled: boolean }> } | null,
  backlog: Array<Line>,
  canRollback: boolean,
  error: { message: string; target: string | null } | null,   // message 给开发者看，英文
}
Line = { lineId: string; speaker: { name: string; color: string | null } | null; text: string; variant: "say" | "narrate" | "quote" }
StoryEvent = LabelEntered { target } | LineShown { lineId, speaker, text } | ChoiceMade { index, text }
           | Sound { channel: "sfx" | "voice", src } | Diverged { step } | Ended | Failed { message }
// LineShown、ChoiceMade 的文字是发生时的语言
```

立绘 `src` 为 `null` 时 UI 显示带名字/表情的**占位框**（美术未交付也能跑）。

## 5. Content Mapper（@sumi/content-mapper）

- `package.json` 中 `"typescript": { "contentMapper": { "exec": ["node", "src/main.ts"], "extensions": [".md"], ... } }`。`tsc` 需要 `--runExternalCode`；语言服务器由 VS Code 的 TypeScript 扩展以 `initializationOptions.runExternalCode`（设置 `js/ts.contentMappers.enabled`，默认开）启用。
- 进程经 stdio 与 tsc / 语言服务器通信：**JSON-RPC 2.0 strict，Content-Length 分帧**（与 LSP 相同，已用 `typescript@7.1.1-rc` 实测）。方法 `initialize`、`openProject`、`closeProject`、`transform`（权威定义：`node_modules/typescript/schemas/contentmapper.schema.json`）。
- 结构：`domain/Protocol.ts`（协议消息的 Schema 与 `ContentMapperRpcs` RpcGroup）、`serialization/`（`Frames`：Content-Length 分帧；`LspJsonRpc`：`RpcSerialization.jsonRpc({ strict: true })` 加分帧）、`server/`（`Projects` 服务：项目句柄 → 编译选项；`handlers`）、`main.ts`（`RpcServer.layerProtocolStdio` + `NodeStdio`；日志走 stderr，stdout 只给协议）。
- `openProject.options` = 本包在 tsconfig `contentMappers[].options` 中的配置，按 `ProjectOptions` 解码（`projectRoot` = tsconfig 所在目录）；无效时以 `optionDiagnostics`（码 `sumi9000`）报在 tsconfig 上并使用默认值。Vite 插件与 CLI **也从同一处读取**，保证单一配置源。
- `positionEncoding` 选 `utf-16`（编译器的偏移即 JavaScript 字符串下标）。
- `transform` 对 `storyRoot` 之外的 `.md` 返回空模块（`export {}`），避免干扰 README 等文档。
- 验收（`packages/content-mapper/test`，真实 tsc 与真实语言服务器）：`tsc --runExternalCode` 把 `.md` 中的类型错误报在**原文行列**；语言服务器的诊断范围恰好覆盖出错的 Markdown，说话人可悬停、跳转到角色定义，表情名可补全，作者代码可跳转、重命名；链接中不存在的标题或文件报在锚点或路径上（TS2305 / TS2307），且不压住其他错误；从链接跳转到标题，从标题查找所有链接，路径中可补全文件名。

consumer tsconfig：

```jsonc
{
  "extends": "../../tsconfig.base.json",
  "include": ["src", "story"],
  "contentMappers": [
    { "package": "@sumi/content-mapper", "extensions": [".md"], "options": { "storyRoot": "story", "gameModule": "src/game.ts" } }
  ]
}
```

## 6. 项目配置（`@sumi/compiler/project`）

- `Project`（`Context.Service`）：一个 Sumi 项目的配置和剧本。Vite 插件、CLI、VS Code 插件都从它取配置；Content Mapper 由 TypeScript 直接给出同一份 options（第 5 节）。
  - `Project.layer({ tsconfig?, cwd? })`：用 TypeScript 7.1 的 JS API（`typescript/async`，`parseConfigFile`）读 tsconfig，不自己解析 JSONC 和 `extends`。`raw.contentMappers` 含从 `extends` 继承的条目（实测）。取 `package` 为 `@sumi/content-mapper` 的那条，`options` 按 `ProjectOptions` 解码，`projectRoot` = tsconfig 所在目录。
  - 形状：`tsconfig`（绝对路径）、`options: CompilerOptions`、`stories`（`storyRoot` 下全部 `.md` 的绝对路径，排序）、`compile(fileName, source?)`（不给 `source` 时读文件）。
  - `compile` 在纯函数 `compile` 的诊断之外检查图片文件：路径指向的文件不存在 → error `PictureNotFound`（`sumi1011`），区间是图片所在段落（清单 `assets` 为此带上 `length`）。纯函数看不到文件，所以这条检查在这里，Vite 插件与 CLI 共用。
  - 失败：`ProjectError { reason: ConfigNotFound | NotConfigured | InvalidOptions }`（`NotConfigured`：tsconfig 里没有 `@sumi/content-mapper`）。
  - `Project.fromParsed(tsconfig, raw)`：从别处已经解析好的 tsconfig（`parseConfigFile(...).raw`）得到同一个项目。VS Code 插件用它：tsconfig 要由语言服务器所用的那个 TypeScript 解析，而它只能经 TS 扩展拿到（11）。`typescript/async` 只在 `Project.layer` 读 tsconfig 时才加载，所以只用 `fromParsed` 的调用方不需要能解析到 `typescript`。
- 编译器主入口仍是纯函数；这个子路径是它的 I/O 边界，需要 `FileSystem`、`Path`（调用方提供 `NodeServices`）。

## 7. Vite 插件（@sumi/vite）

- `sumi(options?: { tsconfig?: string; singleFile?: boolean })`：`configResolved` 阶段经 `Project` 读配置（`tsconfig` 相对 Vite 的 root）。`storyRoot` 必须在 Vite 的 root 之内。
- 转换（`src/stories/transform.ts`）：`storyRoot` 下的 `.md` → `Project.compile(fileName, source)` → `transformWithOxc`（`lang: "ts"`）→ JS，source map 串到 Markdown 原文。必须自己转成 JS：transform 返回 `moduleType: "ts"` 只在 build 中生效，dev 中类型注解会原样到达浏览器（实测）。剧本中图片所在的文件交给 `addWatchFile`，补上缺失的图片后剧本会重新转换。
- 问题的报告：
  - error 级诊断（含 `PictureNotFound`）按位置排序，一起放进一个错误：每行 `消息 (sumi1005, 行:列)`，位置给第一个；`this.error(message, offset)`，dev 中进错误浮层并带 Markdown 的代码框，build 失败。
  - 剧本里 TypeScript 的语法错误由 Oxc 在转 JS 时发现，位置是生成代码的偏移，经 `sourceOffset(mappings, offset)`（`@sumi/compiler`，span map 反查）落回 Markdown。
  - warning → `this.warn`。
  - 不要给 `this.error` 的对象加 `pluginCode`：Vite 的 dev 插件上下文见到它就认为错误已经定位，不再计算 `loc` 与代码框（实测，`_formatLog`）。
- 虚拟模块（`src/stories/virtual.ts`），`import "effect"` 用的是游戏自己的依赖：
  - `virtual:sumi/stories`：`stories`（`import.meta.glob(<storyRoot>/**/*.md, { eager: true, import: "story" })`，以 fileKey 为键）与 `updates: Stream<Stories>`（dev 中每次剧本热更新发出完整的新 `stories`；build 中为 `Stream.empty`）。类型声明在 `@sumi/vite/client`。
  - `virtual:sumi/hot`（只在 dev）：热更新后的剧本经它到达 `updates`。它不能由 `virtual:sumi/stories` 兼任，因为剧本要导入它，而 `virtual:sumi/stories` 导入全部剧本。
- HMR：dev 中每个剧本模块末尾追加 `import.meta.hot.accept`，把新的 `story` 交给 `virtual:sumi/hot`，宿主收到 `updates` 后 `engine.reload`（回放到原位置）。剧本之间互相导入成环：不自接受时改任何剧本都整页刷新；自接受后只更新改动的那个（实测；插件测试在真实 Chrome 中验证页面不刷新而 `updates` 收到新剧本）。`src/game.ts` 等其他模块的改动整页刷新（实测）；Web 宿主在刷新前把位置存进 `sessionStorage`，刷新后恢复。
- 链接指向不存在的标题时：`vite build` 报 `[MISSING_EXPORT]`；vitest 的模块转换不检查，取到 `undefined`，到运行时才成为 `UnknownTarget`（3.1）。链接以 tsc / 编辑器为准。
- vitest 用同一个插件（demo 的测试直接 import `.md`）。

### 7.1 单文件游戏

`vite build`（`singleFile` 默认开）产出**一个 HTML 文件**：代码、样式、全部素材都在里面，双击即可在浏览器中游玩（`file://`）。它只是程序：游戏运行时从不改写它，玩家的存档在浏览器的存储里（8.2）。

- 构建设置（插件的 `config`，`apply: "build"`）：一个 JS chunk（`rolldownOptions.output.codeSplitting: false`）、CSS 不拆分、`assetsInlineLimit: 0`（素材都成为部件，而不是 base64 data URL）、`modulePreload.polyfill: false`；JS 中的资源 URL 经 `experimental.renderBuiltUrl` 改为运行时表达式 `globalThis.__sumiAsset("assets/x-hash.png")`（实测：`new URL("bg/x.png", import.meta.url)` 被改写为 `new URL(globalThis.__sumiAsset(…), import.meta.url)`），CSS 中保持相对路径。
- `generateBundle`（`order: "post"`）收集全部产物（`.map` 除外），生成一个 HTML，删除其余产物。构建必须恰有一个 HTML 入口；标题与 `lang` 取自构建后的 `index.html`，其余内容不保留（游戏挂在 `<body>` 上）。
- 文件编码为 **UTF-16LE，带 BOM**。BOM 决定编码，优先于一切声明。
- 每个产物是 `<head>` 中的一个元素：
  `<script type="application/x-sumi" data-path="assets/x.png" data-type="image/png" data-encoding="identity" data-size="18000">…</script>`
  内容为字节的 **Base63485** 编码；`data-encoding` 为 `gzip`（文本类：`text/*`、JSON、XML、SVG、wasm；构建时 zlib 9 级压缩）或 `identity`（已压缩的媒体）；`data-size` 为 Base63485 文本所含的字节数（压缩后）。入口模块带 `data-entry`。引导脚本在 `<body>` 中，执行时 body 已经存在。
- **Base63485**（`src/domain/Base63485.ts`）：字母表是全部 UTF-16 码元，去掉代理区 U+D800–U+DFFF（UTF-16 解码器会把孤立代理换成 U+FFFD）、U+0000（HTML 在 script 中把它换成 U+FFFD）、U+000D（HTML 把 CR 换成 LF）和 U+003C `<`（避免出现 `</script`），共 65536 − 2048 − 3 = 63485 个。在 `<script>` 的原始文本中，其余码元原样保留，`textContent` 读回的就是写入的码元（实测：全部 63485 个码元在 Chrome 与 Firefox 中原样读回）。
  - 编码：按位读入，每次取 15 位 `u`；`u < 30717` 时再取 1 位 `b`，码值为 `u + 32768·b`（16 位）；否则码值为 `u`（15 位）。码值落在 [0, 63485)，解码时由码值所在区间唯一确定位数。最后一个码值的填充位为 0；`data-size` 指出字节在哪里结束。解码拒绝字母表外的码元、不够 `size` 字节的文本，以及 `size` 字节之后多余的码值。
  - 体积：平均每个码元 15 + 30717/32768 ≈ 15.937 位，即每 2 字节存放 1.992 字节，增加约 0.39%（随机数据实测 0.31%；base64 在 UTF-8 文件中增加 33%）。下限是 log₂63485 ≈ 15.954 位（0.29%）；15.937 是单个码元的前缀码能达到的最大值，且算法是线性时间、流式的（50 MiB：编码 175 ms，解码 122 ms，Node 26）。
  - 代价：HTML 标记与引导脚本是 ASCII，在 UTF-16 中占两倍，它们只有几 KB；代码与样式先 gzip 再 Base63485。
- 引导脚本（`src/singleFile/boot.ts`，构建时用 Vite 的 `build()`（lib、iife、压缩）打包后内联，约 4 KB）：建立 path → 元素表；定义 `globalThis.__sumiAsset(path)`（未压缩的部件在首次使用时解码、建 Blob URL）与 `globalThis.__sumiAssetNames`（部件的 Blob URL ↔ 部件路径，即存档用的 `AssetNames`（4.2）；类型声明在 `@sumi/web/bootstrap`，`run` 见到它就交给引擎）；先解压全部 gzip 部件；把 CSS 中相对样式表路径的 `url()` 换成部件的 Blob URL 后插入 `<style>`；以 Blob URL `import()` 入口模块。启动失败时用 `@sumi/web/bootstrap`（9.2）在 body 里按玩家的语言说明，并附上原因（英文，`<pre lang="en">`）。引导脚本只引用这一个不依赖任何包的模块（引入 `effect` 会使它从 4 KB 变成 77 KB，实测），这也是 `@sumi/vite` 对 `@sumi/web` 的唯一依赖。
- `public/` 目录的文件也成为部件，但代码中以绝对路径（`/x.png`）引用它们时不经过 `__sumiAsset`，单文件中取不到；素材应从模块中引用。

## 8. Web 宿主（@sumi/web）

### 8.1 界面（effect/ui）

- `run(element, { game, stories, updates?, features?, translations?, catalogs? })`：`BrowserHost.mount(Player)`，加上 `Engine.layer`、存储（8.2）、`Audio`、`Localization`（9.2）；`translations` 与 `catalogs` 见第 9 节。
- `Player`（根组件）：model = core 的 `ViewModel` 加界面状态（当前画面、提示）。Query：`Engine.view`、存档列表、设置、当前语言（`CurrentLocalization`）。Subscription：全页按键（`HtmlSubscription.onDocument("keydown")`，9.2）。引擎意图都是 `Command.Service`。
- 可替换的部分是 `Feature.Service`，props / events 用 core 的 Schema（界面文字以 `ui: Ui { locale, dir, messages }` 传入，剧本文字另带剧本的 `locale`）：`Stage`、`Textbox`、`Choices`、`QuickMenu`、`SavesScreen`、`BacklogScreen`、`SettingsScreen`、`TitleScreen`。`@sumi/web` 给出默认实现与默认样式（CSS 变量）；游戏用 `features` 传入 `Textbox.toLayer(MyTextbox)` 这样的 Layer 替换其中任意一个（几个用 `Layer.merge` 合起来），契约不符时编译失败。`withFeatures(features)` 是默认部件加上替换后的全部部件，自己组装页面时用。
- 定制分三层：只改 CSS（美术）→ 替换某个 Feature（UI 程序：按 Schema 开发，用 `HtmlScene` 测试，不需要引擎和剧本）→ 不用 `Player`，直接驱动 `Engine`。
- 音频：`Audio` 服务（Layer）订阅 `view` 里的 `bgm` 与 `events` 里的 `Sound`；受浏览器自动播放限制，第一次用户操作后才出声。
- 开发：`?start=<fileKey>#<anchor>` 从指定标签开始（VS Code「从此处试玩」）；`updates` → `engine.reload`；整页刷新前后保持位置。
- 测试：`@sumi/core/testing` 的引擎 + effect/ui 的 `HtmlScene` / `HtmlPlay`（TestHost + TestClock），不需要浏览器。单文件产物另在真实浏览器中测试（8.3）。

### 8.2 存档

程序与数据分开：游戏文件（7.1）只是程序，存档和设置在浏览器的存储里；要换机器、换浏览器或备份时，导出成一个单独的小文件。不把存档写回游戏文件：那意味着每次存档都重写包含全部素材的整个文件，而且只有 Chromium 能原地写回，其他浏览器每次都得下载一份新的游戏文件。

- 存储：`KeyValueStore` = `BrowserKeyValueStore.layerIndexedDb({ database: "sumi" })`。dev 与单文件用同一个实现。IndexedDB 而不是 localStorage：配额大得多，而且是异步的。引擎的存档在 `sumi/<gameId>/saves/` 下，界面自己的数据（设置等）也在 `sumi/<gameId>/` 下。
- `file://` 下的存储（实测，Chrome 159 与 Firefox 162，关掉页面再打开）：
  - IndexedDB 与 localStorage 都能持久保存。
  - IndexedDB 在两个浏览器中都由全部本地文件共用（Chrome 的源是 `file://`，Firefox 的是 `null`），不同目录、不同文件名也一样。所以键必须带游戏 id（已带）；游戏文件移动、改名或换成新版本后，存档还在。
  - Firefox 的 localStorage 则按目录区分（另一个目录里的同一文件看不到），这是不用它的又一个原因。
  - 换浏览器、换机器、清除浏览器数据时存档不跟着走：用导出 / 导入。
- 导出 / 导入：`SaveFile`（Schema）`{ format: 1, game, exportedAt, entries }` 的 JSON 文件（`<gameId>.sumisave.json`）。`entries` 是 `sumi/<gameId>/` 下全部字符串值，键去掉这个前缀。导入时先解码，`game` 不是本游戏则拒绝；然后逐条写入（同名的槽位被覆盖，其他保留）。

### 8.3 验收

- Base63485：随机字节与全部码值往返；嵌进 HTML 后经真实浏览器解析，`textContent` 读回全部码元（Chrome、Firefox）。
- 插件：单文件产物在真实 Chrome 与 Firefox 中从 `file://` 运行（模块、图片、样式表）；dev 转换；问题报在 Markdown 位置；真实 Chrome 中的热更新不刷新页面。
- demo 的单文件产物（`examples/demo/test/e2e.test.ts`）：在真实 Chrome（CDP）与 Firefox（WebDriver BiDi）中从 `file://` 打开，能显示台词、推进、选择、存档；关掉页面再打开能读档，读档后画面上的每张图片（包括只来自存档、没有被重放重新设置的背景）都加载成功；导出的存档文件导入到另一个浏览器的新配置中能读档（Chrome → Firefox，Firefox → Chrome）。读者语言见 9.4。
- 语言（9.4）：测试浏览器的语言由测试给出（Chrome `--accept-lang`，Firefox 的 `intl.accept_languages`），不随运行测试的机器变；单文件在两个浏览器中启动失败时，以 `ar-EG` 读者的语言（`ar-SA`，从右到左）说明。

### 8.4 Web 平台基线

- 基线是 Web 平台 Baseline「广泛可用」（以 `web-features` 3.50.0 的数据为准，2026-12）：浏览器端代码与样式只用这一级的 HTML / CSS / DOM / `Intl`。用到的包括：`<dialog>`（模态、`cancel` 即关闭请求）、容器查询与 `cq*` 单位、`dvw`/`dvh`、`lh`、级联层、逻辑属性、`aspect-ratio`、`overflow: clip`、`translate`、`:is()`、`:focus-visible`、`::backdrop`、`color-scheme`、`prefers-reduced-motion`、`hyphens`、`font-synthesis-style`、IndexedDB、`DecompressionStream`、Blob URL、`navigator.userActivation`、`navigator.languages`、`Intl.Segmenter`（2026-10 起广泛可用）、`Intl.Locale`、`Intl.DisplayNames`、`Intl.PluralRules`、`Intl.NumberFormat`、`Intl.DateTimeFormat`。
- 不加 polyfill、厂商前缀，也不写按浏览器分支的代码。没到基线的标准功能只能作为**增强**，在代码里标明，缺了它功能不受影响：`user-select`、`accent-color`、`KeyboardEvent.code`（9.2）。`text-wrap: pretty`、`Intl.Locale.prototype.getTextInfo`、`Intl.MessageFormat` 等等到基线再用。
- JS 语法用 Vite 8 默认的 `build.target: "baseline-widely-available"`（Vite 8.4.4 中为 chrome111、edge111、firefox114、safari16.4）；它只决定语法降级，可用的 API 以上一条为准。
- 判断一个功能是否可用，查 `web-features` 的 `status.baseline`（`"high"` 才可用），不凭印象；查不到 id 的按 BCD 键查（`compat_features`）。

## 9. 语言（国际化与本地化）

剧本的语言与界面的语言是两件事：剧本由作者写成一种语言，再翻译成若干种；界面（按钮、设置、提示）由 Sumi 提供多种语言。玩家想读的语言决定两者，两者可以不同。

### 9.1 剧本（@sumi/core）

- `defineGame({ locale })` 必填：剧本原文的语言。`defineGame` 用 `Intl.getCanonicalLocales` 规范化（`en-us` → `en-US`），不合法时抛 `RangeError`。
- 显示给玩家的每段文字都是 `Text { id, template, args }`（`domain/Text.ts`），核心里保持语言中立：场景、回看、菜单和存档存的都是 `Text`，引擎在生成视图模型时才按当前语言格式化（4.4）。所以 `engine.setLanguage(language)` 之后，文本框、回看、菜单、说话人、立绘的替代文字、标题和存档预览立即换成新语言；用一种语言存的档可以在另一种语言下读。
- 文字 ID：行 ID（2.4），以及 `game:title`、`cast:<角色键>`、`speaker:<名字>`。
- 译文 `Translation`：JSON 对象，文字 ID → `{ source, text }`：`source` 是翻译时的原文模板，`text` 是译文模板（还没翻译时为 `null`）。占位符 `{0}`、`{1}`… 与原文相同，可以换顺序。只有 `source` 仍等于这段文字现在的模板时才用译文：固定了 ID 的台词（10）在翻译之后改过，就显示原文，直到译者核对、把 `source` 改成新的原文，而不会显示一句说的是旧意思的译文。没有译文的 ID 显示原文。一种语言一个目录：`locales/<标签>/story.json`。`run` 的 `translations` 以标签为键，值是**返回译文对象**的函数，例如 `{ ja: () => import("../locales/ja/story.json").then((m) => m.default) }`（JSON 模块的 `import()` 得到的是模块，译文在 `default` 上；用 `import.meta.glob` 时给 `import: "default"`）。译文解码失败时记一条 warning，用原文。
- 格式化（`Text.format`）：数字参数用 `Intl.NumberFormat(locale)`（`ar-SA` 是阿拉伯-印度数字 `١٬٢٣٤٫٥`，`de-DE` 是 `1.234,5`，`hi` 按印度习惯分组 `12,34,567`）；其余参数是 `String(v)`。
- 打字机按**字素簇**（`Intl.Segmenter`）推进：`textSpeed` 是每秒字素数，`revealed` 总落在字素边界上，泰文的上下标符号、天城文的连字、组合 emoji 不会被拆开（实测 `"ที่นี่ 👨‍👩‍👧"`：15 个 UTF-16 码元、4 个字素，依次显示到 0、3、6、7、15）。

### 9.2 界面（@sumi/web）

- 界面文字在目录（catalog）里，一种语言一个目录：`src/locales/<标签>/messages.ts`。第一批 16 种：`ar-SA`、`de-DE`、`en-US`、`es-ES`、`fr-FR`、`hi`、`id`、`ja`、`ko`、`pt-BR`、`ru`、`th`、`tr`、`vi`、`zh-Hans`、`zh-Hant`；哪一种都不合适时用 `en-US`。目录按需动态加载，游戏文件带着全部目录，只加载用到的那个。游戏可以用 `run` 的 `catalogs` 增加语言或替换某个目录。
- `Messages` 是 Schema。计数的消息是 `Plural { zero?, one?, two?, few?, many?, other }`，按 `Intl.PluralRules` 选形式；每种语言只写它的复数规则用到的那几类（`ar` 六类，`ru` 为 one / few / many / other，`fr`、`es`、`pt` 为 one / many / other，`ja`、`ko`、`zh`、`th`、`vi`、`id` 只有 other）。测试逐一核对：每个目录都能按 Schema 解码、没有多余的键；复数形式恰是该语言的类别；占位符与 `en-US` 一致（只有 zero / one / two 的形式可以不写数字，如「لم يُستورد أي عنصر」）。
- 消息格式化（`Messages.format` / `plural`）：数字按界面语言格式化；字符串参数（时间、文件名、游戏 id）包在 Unicode 双向隔离符 U+2068 … U+2069 里，不会打乱从右到左的句子。百分比、秒数、存档时间用 `Intl.NumberFormat` / `Intl.DateTimeFormat`（`th` 用佛历，2026 年显示为 2569 年）。
- 「游戏无法启动」不在目录里，在 `@sumi/web/bootstrap`（`src/locales/bootstrap.ts`）：此时什么都还没加载，它不依赖任何包，`run` 启动失败与单文件的引导脚本（7.1）都用它。
- 选语言（`Localization` 服务）：想读的语言 = 设置里选的语言（`Preferences.language`，`null` 为跟随浏览器），加上浏览器的 `navigator.languages`（随 `languagechange` 更新）。剧本的语言在 `game.locale` 与各译文中选，都不合适就用原文；界面的语言在目录中选，都不合适就用 `en-US`。两者用同一个列表，所以读日语的玩家在没有日译的中文游戏里，看到日语界面和中文剧本。
- 匹配（`Locale.negotiate`）：按想读的顺序，对每个标签依次找：标签相同 → 用 `Intl.Locale.prototype.maximize` 补全后语言、文字、地区都相同 → 语言与文字相同。所以 `zh-TW`、`zh-HK` 读 `zh-Hant`，`zh-CN`、`zh-SG`、`zh` 读 `zh-Hans`，`pt-PT` 读 `pt-BR`，`es-419` 读 `es-ES`，`ar-EG` 读 `ar-SA`，`en-GB` 读 `en-US`；文字不同的不算（`zh-TW` 不读 `zh-Hans`）。不合法的标签跳过。
- 设置里的语言以各自的名字列出（`Intl.DisplayNames`：「日本語」「العربية」「简体中文」），只有两个语言同名时才加上地区。
- 方向由文字决定：`maximize()` 得到的文字是从右到左的（Unicode Bidi_Class 为 R 或 AL 的文字：Arab、Hebr、Thaa、Syrc、Nkoo 等），就是 `rtl`。`Intl.Locale.prototype.getTextInfo` 还不是 Baseline，不用。
- 标记：播放器的根元素带界面的 `lang` / `dir`；剧本文字（标题、台词、说话人、选项、回看、存档预览、立绘占位）各自带剧本的 `lang` / `dir`，二者可以不同，浏览器据此选字体、断行、断词。`run` 还设置 `<html lang dir>` 与 `document.title`。给开发者看的错误信息是英文，标 `lang="en" dir="ltr"`。
- 快捷键：1–9 选选项，PageUp 回滚，A 自动，S 快进。按 `key`（当前键盘布局打出的字符）匹配；另以 `code`（键的位置）匹配作为增强，所以俄文布局在 A 的位置打出 `ф` 也能切换自动。输入法组字（`isComposing`）、在可编辑元素中、按着 Ctrl / Alt / Meta、长按重复、对话框打开时，都不当作快捷键。
- 默认主题：字体只用通用族 `serif` / `sans-serif`，浏览器按 `lang` 选字体（日文得到日文字形，而不是中文字形）；不用 `system-ui`（系统界面语言的字体）。`hyphens: auto`；韩语 `word-break: keep-all`（在词间空格处断行），其中别的语言的文字恢复为 `normal`；斜体只用于字体本身有斜体的文字（`font-synthesis-style: none`），汉字、阿拉伯文、泰文等不会被斜切；标题不加字间距（会拆开阿拉伯文与天城文的连笔）。界面全用逻辑属性，随 `dir` 镜像；舞台是画面，不镜像。以上计算样式在真实 Chrome 与 Firefox 中核对过。

### 9.3 还没有的

- 剧本模板的复数、性别、序数：等 `Intl.MessageFormat`（TC39 提案）进入 Baseline。在那之前，作者可以在行内代码里自己选词。
- 注音（`<ruby>`）与竖排（`writing-mode`）：两者都已是 Baseline，但 Markdown 方言里还没有写法。
- 按语言区分的语音（`voice/<lineId>.ogg` 只有一套）。
- 编译器诊断与 CLI 只有英文（TypeScript 的诊断随 TypeScript 的语言设置）。VS Code 插件的界面已覆盖这 16 种语言（11）。

### 9.4 验收

- core：`setLanguage` 之后标题、文本框、说话人、`???` 说话人、立绘名、菜单、回看都换成新语言，数字换成该语言的数字；英文存的档在日文下列出、读取；打字机按字素显示。
- web：16 个目录的完整性（见 9.2）；语言匹配与方向；各部分以英文、阿拉伯文、俄文渲染；播放器在 `en-GB` 浏览器中显示英文，在 `ar-EG` 浏览器中从右到左、用阿拉伯-印度数字，在 `ja-JP` 浏览器中日语界面配中文剧本，在不报告语言的浏览器中用 `en-US`；设置里切换语言立即生效并保存；快捷键在俄文布局与输入法组字时的行为。
- demo（`examples/demo`，剧本为简体中文，带 `en-US`、`ja`、`ar-SA` 译文）：每份译文完整、与现在的原文一致、占位符不缺（用 `@sumi/cli` 的 `extract` 检查）；单文件游戏在真实 Chrome 与 Firefox 中，`ja-JP` 读者看到日语界面与日语剧本，`ar-EG` 读者看到阿拉伯语界面与剧本、从右到左、阿拉伯-印度数字，`fr-FR` 读者看到法语界面与中文原文（没有法译，不退到英语）。

## 10. CLI（@sumi/cli，`sumi`）

用 `effect/cli`。每个命令都有 `--project` / `-p`（tsconfig，默认 `./tsconfig.json`），项目由 `Project.layer` 读出（6）。失败都是带 `CliError.userMessage` 的 `Schema.TaggedError`：`effect/cli` 把说明写到 stderr，退出码 1。包结构：`domain/`（这些失败）、`loading/`（`GameModules`）、`checking/`（`Diagnostics`）、`translation/`（`Extraction` 纯函数、`TranslationFiles`）、`commands/`（每个命令一个文件，`sumi.ts` 组合，`bin.ts` 是入口）。

剧本在 Node 中运行（`GameModules` 服务）：作用域内用 `module.registerHooks` 注册 load 钩子，对故事根目录下的 `.md` 调 `compile`，返回 `format: "module-typescript"`，由 Node 去掉类型；作用域结束时 `deregister`。所以运行剧本不需要 Vite，相应地 `src/game.ts` 不能依赖 Vite 专有的功能。

- `sumi check [--pretty]`：用 TS API（`runExternalCode`）打开项目，逐文件取语法与语义诊断，再加上配置与程序诊断，不受第 3 节“mapper 诊断压住类型错误”的影响（实测：同一项目 `tsc` 只报 `sumi1002`，API 还报出了全部 8 个类型错误）。再加上只有编译器看得到的：warning（Content Mapper 只报 error）与不存在的图片文件（`sumi1011`），换算成 TS 诊断的形状（行、UTF-16 列、所在的行）。按文件与位置排序，用 TS 自己的 `formatDiagnostics`（输出不是终端时）或 `formatDiagnosticsWithColorAndContext`（终端，或 `--pretty`）输出，与 `tsc` 一致。有 error 时退出码 1。
- `sumi explore [--depth N]`：`Testing.explore`（默认深 6 层选项）：结局数、被截断的路径数、走到的标签数与没走到的标签、失败的路径（选项序号，可交给 `Testing.play` 重现）。有失败时退出码 1。
- `sumi i18n extract --locale <标签>`：生成或更新 `locales/<标签>/story.json`（9.1）。标签先规范化（`pt-br` → `pt-BR`），不合法的、与剧本原文相同的拒绝。文字按读者遇到的顺序排列：`game:title`、`cast:*`（角色定义的顺序），然后是各剧本的台词与选项，匿名说话人（`speaker:*`）排在他第一句话之前；剧本的顺序是从 `game.start` 所在的文件出发、沿 manifest 的跳转逐个走到的顺序，走不到的排在最后。与已有文件合并：
  - 新的 ID：`{ source: 原文, text: null }`。
  - 没翻译的：`source` 换成现在的原文。
  - 翻译过、原文又改了的：原样保留（运行时显示原文，直到译者核对，见 9.1），并在输出中列出旧原文与新原文。
  - 已经不存在的 ID：不写进文件，在输出中列出原文与译文，提示 `sumi ids pin`（没有固定的行 ID 随文字变化，改一个字，译文就对不上）。
  - 已有的文件不是译文（解码失败）：报错，文件不动。
- `sumi ids pin`：给没有显式 ID 的行写入 `<!-- #id -->`，值就是当前的哈希 ID，所以运行时与译文里的 ID 都不变。送翻译、录音之前先固定。编译器提供纯函数 `pinLineIds`，VS Code 插件共用。
- `sumi play [--from <目标>] [--locale <标签>] [--seed N]`：终端试玩：先显示标题，每当要玩家继续时显示那一行（说话人: 台词），要玩家选择时列出选项。回车继续，数字选择（按剧本语言的数字编号，阿拉伯-印度数字与 ASCII 数字都认），`b` 回滚，`q` 或输入结束退出。`--from` 从 `file.md` / `file.md#锚点` 开始（VS Code 的「从此处试玩」可用）；`--locale` 读 `locales/<标签>/story.json`，没有这个文件就报错并提示 `extract`。画面、音乐、打字机都不显示，存档只在内存里。剧情失败时说明失败的目标，退出码 1。
- 不做静态的“不可达标签”“未使用素材”检查：剧本代码可以 `jump()` 到任意目标、使用任意素材，静态判断只能靠猜。没走到的标签由 `explore` 实际跑出来；不存在的图片是确定的，归 `check`。
- 验收（`test/cli.test.ts`）：在 fixture 游戏的副本里以 `node src/bin.ts` 真实运行每个命令（真实的 TypeScript 与 Node 模块加载），核对输出与退出码：剧本与代码里的类型错误、缺失的图片、warning 落在 Markdown 的行列上；探索到的结局与失败路径；提取、翻译、固定 ID、改台词、删台词之后再提取；脚本输入的试玩（含阿拉伯文译文与数字）。

## 11. VS Code 插件（sumi-vscode）

只做 TypeScript 与 VS Code 自带的 Markdown 功能之外的部分。以下“实测”均在 VS Code 1.149 与 `typescriptteam.native-preview` 1.0.2（语言服务器为本仓库的 TypeScript 7.1.1-rc，经 `js/ts.tsdk.path` 指定）中进行。

- 交给 TypeScript：激活时调原生预览扩展的 `registerContentMappers("sumi", [{ extensions: [".md"] }])`，该扩展把 `.md` 加入语言客户端的文档选择器，语言服务器再按项目 tsconfig 里的 `contentMappers` 决定哪些文件属于剧本（第 3 节）。实测：不注册时剧本里没有悬停；注册后类型、诊断、跳转、引用、悬停、补全都来自 TS，插件不重复实现；故事根目录之外的 Markdown（README 等）没有诊断。扩展列为 `extensionDependencies`，`engines.vscode` 随它（`^1.126.0`）。
- 语义着色：TS 的语义标记已给剧本里的代码着色，而且只在剧本文件中。实测语义标记只经 `Verbatim` 段映射，所以说话人映射为 `Verbatim`（第 3 节），着色为 `property`。不做 TextMate 注入：注入作用于所有 Markdown，README 里的行内代码、`**Note**:` 也会被当作剧本着色。
- 锚点：VS Code 自带的 Markdown 语言功能提供锚点补全与改标题同步改链接。实测它的 slug 与 `github-slugger` 逐字一致，但给每个标题（含 H1）取 slug；编译器已照此取锚点（2.1），因此不需要 `registerLspMiddleware`。
- 插件自己做：
  - CodeLens「从此处试玩」：文件开头与每个标签各一个，目标为 `file.md` 与标签的规范形目标。命令 `sumi.play` 也可从命令面板调用，目标取光标所在的标签。
    - dev 服务器是一个 VS Code 任务（`type: "sumi"`，带 `port`），在项目根目录运行项目自己的 `node_modules/.bin/vite --port <空闲端口> --strictPort`，终端里看得到输出，用户也可以停掉它。同一项目的任务仍在运行就复用；等到服务器应答 HTTP 请求再打开，任务结束或一分钟不应答都报错。
    - 在 VS Code 自带的 Simple Browser（`simpleBrowser.api.open`）里打开 `?start=<目标>`（`@sumi/web` 读这个参数），开在旁边一栏、不抢焦点。
  - `Sumi: 固定行 ID`：调编译器的 `pinLineIds`，以一次 `WorkspaceEdit` 改当前文档（可撤销），并说明固定了几个。
  - 剧情流程图：webview 面板，每个项目一个。各剧本按阅读顺序（`readingOrder`，从当前剧本出发）成列，列中是标签；跳转与调用是两种曲线，同列的绕到列外侧。点标题或标签打开相应位置；保存剧本时重画（未保存的打开文档按编辑器里的文字编译）。页面只允许自己带 nonce 的样式与脚本，颜色取 VS Code 主题变量，书写方向随 VS Code 的显示语言。
- 项目：从文件向上找最近的 `tsconfig.json`；tsconfig 由 TS 扩展所用的同一个 TypeScript 解析（经该扩展的 `initializeAPIConnection`，即 `typescript/async` 的 `API`），结果交给 `Project.fromParsed`（6）。按 tsconfig 缓存，`tsconfig*.json` 变化时清空并刷新 CodeLens。没有配置 `@sumi/content-mapper` 的项目不算 Sumi 项目，什么也不显示。
- 语言：界面文字用 `vscode.l10n`，清单文字用 `package.nls.*.json`，覆盖第 9 节的 16 种语言（VS Code 的语言标识：`zh-cn`、`zh-tw`、`pt-br` 等，英文在代码中）。数字按 VS Code 的显示语言格式化。
- 结构：`host/`（命令、Disposable 与 Effect 的衔接，输出通道日志）、`typescript/`、`project/`、`play/`、`ids/`、`flow/`（纯函数 `Flow`、`Page`，webview 脚本，面板），`domain/`（失败及其说明）。主体是一个 `ManagedRuntime`：每个功能是一个 `Layer`，注册的 Disposable 由 `Scope` 释放，`deactivate` 即 `dispose`。esbuild 打包成 `dist/extension.cjs` 与 `dist/flow.js`；`typescript` 不打包，`typescript/async` 只在需要读 tsconfig 时才加载（它来自用户选定的 TypeScript）。
- 验收：
  - `test/units.test.ts`：试玩目标、地址，流程图的顺序与跳转，页面的转义与 CSP，每种语言的文字都齐全且保留占位符。
  - `test/webview.test.ts`：在 Chrome 中打开流程图页面（webview 是 Chromium），从左到右与从右到左两种方向下，每条曲线都起止于标签正确一侧的中点；点击报告目标；收到更新后重画。
  - `test/vscode.test.ts`：在本机 VS Code 中运行（独立的用户目录与扩展目录，只装 TS 原生预览扩展），打开 demo 的副本，核对：悬停给出项目的类型；说话人着色为 `property`；锚点补全含编译器生成的全部锚点；CodeLens 的位置与目标；README 没有 CodeLens 和诊断；固定行 ID 后与原文相同；从标签试玩两次只启动一个 dev 服务器，Simple Browser 显示游戏；流程图面板打开。去掉 `registerContentMappers` 或服务器复用，相应的检查都会失败。

## 12. 变更记录

（实现中对本规格的任何偏离写在这里：日期、包、内容、原因。）

- 2026-12-17 · core · `labels` 以锚点为键，另附 `anchors` 数组给出顺序。原因：同名标题只有锚点唯一；形如整数的键会被 JavaScript 重排。
- 2026-12-17 · core · prelude 增加 `jump(target)`：行内代码不能 `return`，所以 `Sumi.run(goto(x))` / `jump(x)` 以 `Jump` 失败离开标签，由蹦床接住。`end()` 结束当前调用帧（顶层即游戏结束）。
- 2026-12-17 · core · `$` 的类型为 `Types.DeepMutable<State>`：Schema 的 Type 是只读的，而 `$.love += 1` 是剧本最常见的写法。会话解码检查点得到的是自己独有的新值，所以交给剧本修改是安全的。
- 2026-12-17 · core · 不设 `SaveStore` 服务，`Engine` 直接用 `KeyValueStore`（`toSchemaStore` + 前缀）；`Sfx`/`Voice` 事件合并为 `Sound { channel }`；`Game.layer` 提供插件服务，并参与剧本代码的类型检查。
- 2026-12-17 · core + compiler · 菜单项内容改为 `choice` 的生成器 body，表情改为单独的 `express`；说话人生成为 `game.cast.<名字>`，只有 frontmatter `cast` 才进入代码作用域。（当时给出的原因“span map 的段在两份文本中都必须有序”是误读，见下一条。）
- 2026-12-17 · compiler · 只有纯函数 `compile`，不设 `Compiler` 服务和 `compileSync`。原因：调用方都已在 Effect 里，再包一层服务不能消除任何复杂度。
- 2026-12-17 · compiler · 只 import 用到的 prelude 名字，`$` 参数也只在用到时声明，以免项目开启 `noUnusedLocals` / `noUnusedParameters` 时剧本报错。
- 2026-12-17 · core + compiler · 按 Interface / Data / Service 重新划分（见 0.1）：
  - 数据连同其纯函数进 `domain/`；`Settings`、`Text`、`Timeline` 以及编译器的 IR、`CompileInput`、`CompileResult`、`SourceMap` 都改为 Schema。
  - 服务 id 带上目录，接口改为方法签名，方法用 `Effect.fn("Engine.*")`。
  - 错误改为 `reason` 联合：`restore` / `load` 统一为 `SaveError`。
  - 原因：与 Effect 文档的约定一致；Schema 让测试能验证产物确实符合声明的数据形状（这一步查出了 source map 中 `file: undefined` 的问题）。
- 2026-12-17 · compiler + core + content-mapper · 用真实 `tsc` 7.1.1-rc 及其语言服务器实测 span map，结论与改动：
  - 段只需在生成代码中有序，在源码中可以交叉、重复。`render` 不再丢掉“破坏源码顺序”的段；带条件的菜单项恢复了目标的映射。
  - 菜单的 `choice` body 与 `game.cast.X` 保留，理由改为它们本身的好处：一项在一处、没有下标；无需 frontmatter 也能引用任何角色，拼写错误报在名字上。
  - 表情：改成 `say(..., { expr })` 后实测发现，TypeScript 把错误报在属性名 `expr` 上（Markdown 中没有对应位置，tsc 只能给出虚拟代码的行列）。因此表情保持为 `express` 的参数，`express` 改为返回角色，生成 `say(yield* express(who, "x"), text)`：一行一条语句，说话人只出现一次。
  - 表情字面量原先只映射内容，错误从引号开始，tsc 把它落到前一段的末尾（`**爱丽丝**` 的 `**`）。旧测试自己换算位置并“往后多试一个字符”，掩盖了这个问题。现在引号映射到表情名边缘的空区间，错误恰好覆盖表情名。
  - 每条语句的生成代码开头锚定到其 Markdown 块：不可达代码等整句诊断不再从上一行开始。
  - `Game.cast` 的类型改为同态映射（`[K in keyof C]`），说话人可以跳转到 `src/game.ts` 中的角色定义（原先 `keyof C & string` 丢掉了声明链接）。
  - Content Mapper 实现为 `effect/rpc` 服务（Content-Length 分帧的 strict JSON-RPC）。mapper 诊断在 tsc 中会压住全部类型错误，见第 3 节。
- 2026-12-17 · content-mapper · 对照 Svelte、Astro、MDX、css-modules-kit、gql.tada 的 content mapper 与 typescript-go 源码：
  - “mapper 诊断压住类型错误”确实存在，而且是设计如此（见第 3 节）。主流做法是 mapper 诊断只报解析错误，其余检查交给生成代码的类型检查。
  - 更正“源码中的段可以重复”：只有完全相同的区间可以重复，部分重叠或嵌套会让整个文件失效。现有生成代码符合这条规则，编译器测试已按 `Validate` 的规则逐条检查。
- 2026-12-17 · compiler · 删除对 `Math.random`、`Date.now` 等写法的检测（原诊断码 1008）。原因：按文本匹配的检测并不可靠，既会漏报，也会误报；而且它只是 warning，content mapper 本来也不上报。
- 2026-12-17 · compiler + content-mapper · 链接改为 import，照 gql.tada 的做法（见 2.1、3、3.1）：
  - 原因：锚点校验原先是 mapper 诊断（1001），在 `tsc` 中会压住全部类型错误，而且只能查同一个文件。改为 import 后，不存在的标题或文件就是普通的 TypeScript 错误（TS2305 / TS2307），跨文件同样检查，也不压住别的错误。另外还能从链接跳转到标题，从标题查找所有链接。删除 `check` 与诊断码 1001。
  - story 模块改为以 `story` 导出剧本，不再默认导出。原因：有默认导出时，TypeScript 对缺失的标题报 TS2614，并建议“改用默认导入”。
  - 运行时不变：导出值就是规范形目标字符串。
  - TypeScript 不给字符串导入名补全，所以链接里的锚点没有补全，路径有。
- 2026-12-17 · vite + web + cli + vscode · 按已完成的 core / compiler / content-mapper 重新设计剩余模块（第 6–10 节），依据实测：
  - 配置：TS 7.1 自带 JS API，`parseConfigFile` 的 `raw.contentMappers` 含继承来的条目，所以新增 `@sumi/compiler/project`，各工具共用，不自己解析 tsconfig。
  - CLI：`sumi check` 改用 TS API 逐文件取诊断，类型错误不再被 mapper 诊断压住；剧本经 `module.registerHooks` 在 Node 中加载；删去静态的 `sumi lint`（只能靠猜），改由 `explore` 与 `check` 给出确定的结果；新增 `sumi ids pin`。
  - Vite：dev 中 `moduleType: "ts"` 不生效，插件自己调 `transformWithOxc`；剧本模块自接受 HMR，否则成环的导入使每次修改都整页刷新；不存在的图片报错。
  - Web：按 effect/ui 的方式组织，可替换的部分是 `Feature.Service`；构建为单文件 HTML（UTF-16LE + Base63485），状态写在文件里（参考 TiddlyWiki）。
  - VS Code：只做 TS 与 VS Code 自带 Markdown 功能之外的部分。
- 2026-12-17 · web + vite · 以 Web 平台 Baseline「广泛可用」为基线（8.4）：去掉 `happy-dom`，界面只用平台原生的 HTML / CSS / DOM；没到基线的功能只作为标明的增强。
- 2026-12-17 · core + web + vite + compiler · 国际化与本地化（第 9 节），新增第 9 节，原第 9–11 节顺延为 10–12：
  - `defineGame` 新增必填的 `locale`。核心改为语言中立：场景与存档存 `Text`，视图模型按当前语言生成（4.4 的形状随之改变：`locale`、`title`，回看条目与文本框同为 `Line`）；`Engine` 新增 `setLanguage` 与 `language` 选项；删除 `Translations`（`Context.Reference`）。原因：语言是引擎在运行中可以改变的状态，而不是剧本代码读取的环境；切换语言必须让已经显示的内容也换过来。
  - `SaveData` 升为 version 2：`preview` 存 `Text`，因此存档可以在任何语言下列出。
  - 立绘位置删去 `左`/`中`/`右` 别名，只留 `left`/`center`/`right` 与数字：方言里的代码不随某一种语言。
  - 打字机按字素簇推进，数字按语言格式化；`ViewModel.textbox.revealed` 改为字素边界上的 UTF-16 偏移。
  - 界面 16 种语言、默认 `en-US`，以 `Intl` 匹配与判断方向；默认主题去掉以简体中文字体为先的字体栈与 `system-ui`，改用通用族。
  - 单文件引导脚本的失败提示改用 `@sumi/web/bootstrap`，`@sumi/vite` 因此依赖 `@sumi/web`。
  - 测试用浏览器（`@sumi/browser-testing`）改为显式给出语言：`Browser.chrome({ languages })`，测试结果不再随运行测试的机器的语言变。
- 2026-12-17 · core + compiler · 译文条目由字符串改为 `{ source, text }`（9.1）。原因：只存译文时，固定了 ID 的台词改过之后仍显示旧译文，说的可能已是另一个意思；记下翻译时的原文，运行时就能判断译文是否还对得上，`extract` 也能列出要核对的条目。manifest 的说话人改为 `{ name, cast }`，`extract` 据此区分 `cast:*` 与 `speaker:*`。
- 2026-12-17 · cli · `sumi play` 不接位置参数 `[target]`，改为 `--from`；增加 `--locale`、`--seed`。
- 2026-12-17 · core · `EngineOptions.instant` 取代 `Testing.instant` 设置（`textSpeed: Infinity, transitionMs: 0`）。原因：设置只管打字机与默认转场时长，剧本里写明时长的 `transition(kind, ms)` 与 `wait()` 照样按真实时间等待，于是 `explore` 与 `sumi play` 每遇到一次就停顿，在 `TestClock` 下的测试里则永远等不到。
- 2026-12-17 · core + vite + web · 存档里的素材地址改为长久的名字（`AssetNames`）。原因：demo 的端到端测试发现，单文件游戏的存档把 Blob URL 存进检查点，而 Blob URL 只在创建它的页面里有效：在新标签页读档、或导入到另一个浏览器后，只来自检查点的背景与音乐都加载不出来（Chrome 静默失败，Firefox 报安全错误）。
- 2026-12-17 · compiler · 标题（H1）与不是标签的标题也占用 slug。原因：在 VS Code 1.149 中实测 Markdown 的锚点补全，它与 `github-slugger` 逐字一致，但和 GitHub 一样给文档里的每个标题都取 slug；编译器原先只给标签取，与标题同名的标签（demo 的 `## 末班车`）在 VS Code 和 GitHub 里是 `#末班车-1`，在编译器里却是 `#末班车`，补全出的链接会报 TS2305，预览里的链接则跳到标题。demo 的这个标签改名为 `## 车来了`。
- 2026-12-17 · compiler + content-mapper · 说话人由 `Alias` 改为 `Verbatim` 映射（3）。原因：在 VS Code 中实测，TS 的语义标记只经 `Verbatim` 段映射，说话人原先没有着色；改后与代码中的 `game.cast.X` 一样着色为 `property`。content-mapper 的 LSP 测试据此新增语义标记的检查（客户端须声明标记类型与修饰符，否则服务器什么也不返回）。
- 2026-12-17 · compiler + cli · `readingOrder` 从 CLI 移到编译器（`domain/StoryManifest`）：`sumi i18n extract` 与 VS Code 的流程图都按它排列剧本。
- 2026-12-17 · compiler · 新增 `Project.fromParsed`，`typescript/async` 改为用到时才加载（6）。原因：VS Code 插件要用 TS 扩展所选的 TypeScript 解析 tsconfig，插件包里不带 TypeScript。
- 2026-12-17 · vscode · 按实测确定插件的范围（11）：不做 TextMate 注入（TS 的语义标记已经只给剧本着色，注入会改变所有 Markdown 的着色）；不用 `registerLspMiddleware`（编译器的锚点改为与 VS Code 一致后，补全出的锚点就是编译器的锚点）；dev 服务器作为 VS Code 任务运行；在 Simple Browser 中试玩。
- 2026-12-17 · web · `run` 的 `features` 改为任意几个部件的 Layer（类型参数 `F extends Features`），新增 `withFeatures`。原因：写 README 时发现 8.1 的写法 `features: Textbox.toLayer(MyTextbox)` 编译不过：`Layer` 的输出类型是逆变的，只提供一个部件的 Layer 不是 `Layer<Features>`。原先没有测试用到 `features`；现在测试编译这种写法，并核对替换的部件生效、其余仍是默认。
