# Sumi

用几乎不加扩展的 Markdown 写视觉小说，编译成 Effect 4 的 TypeScript。剧本在编辑器里就是 TypeScript：类型错误报在 Markdown 的行列上，说话人可以跳转到角色定义，链接是 import，指向不存在的标题时由 TypeScript 报错。

```markdown
## 站台

![夜里的站台](bg/platform.svg)

**阿遥**（微笑）：我叫阿遥。离进站还有 `还剩($.waited)` 分钟呢。

- [陪她等](#陪她等)
- [去候车室](./waiting-room.md) `$.coins >= 1`
```

规格（语法、编译、运行时、各工具的行为与验收）在 [SPEC.md](SPEC.md)，实现与规格的偏离记在它的第 12 节。

## 包

| 包 | 作用 |
| --- | --- |
| [`@sumi/core`](packages/core) | 运行时：执行剧本、视图模型、确定性回放（存档、读档、回滚、热重载）、语言中立的文字 |
| [`@sumi/compiler`](packages/compiler) | Markdown → TypeScript 模块、span map、source map、清单、诊断；`@sumi/compiler/project` 读项目配置 |
| [`@sumi/content-mapper`](packages/content-mapper) | TypeScript 7.1 的 Content Mapper：`tsc` 与编辑器把剧本当 TypeScript 检查 |
| [`@sumi/vite`](packages/vite) | Vite 插件：转换剧本、热更新、单文件 HTML 游戏 |
| [`@sumi/web`](packages/web) | 浏览器里的播放器（effect/ui），可替换的界面部件，16 种界面语言 |
| [`@sumi/cli`](packages/cli) | `sumi check` / `explore` / `play` / `i18n extract` / `ids pin` |
| [`sumi-vscode`](packages/vscode) | VS Code 插件：从此处试玩、固定行 ID、剧情流程图 |
| [`@sumi/browser-testing`](tools/browser) | 测试用：以 CDP / WebDriver BiDi 驱动真实的 Chrome 与 Firefox |
| [`demo`](examples/demo) | 示例游戏《末班车》，带英、日、阿拉伯语译文 |

依赖只从下往上：`core` ← `compiler` ← `content-mapper`、`vite`、`cli`、`vscode`；`web` 依赖 `core`，`vite` 的单文件引导脚本只用 `@sumi/web/bootstrap`。

## 开发

需要 Node 26 以上与 pnpm 12（`devenv.nix` 给出了这套环境）。

```sh
pnpm install
pnpm typecheck      # 每个包的 tsc；demo 带 --runExternalCode（剧本经 Content Mapper 检查）
pnpm test           # 全部测试
```

测试不做模拟，用的都是真实的工具，所以还需要：

- Chrome 与 Firefox：浏览器端的测试（`SUMI_CHROME` / `SUMI_FIREFOX` 指定可执行文件，否则用 macOS 的默认安装位置或 `PATH` 上的 `google-chrome` / `firefox`）。
- VS Code 与它的 TypeScript 原生预览扩展（`typescriptteam.native-preview`）：插件的测试（见 [packages/vscode](packages/vscode)）。

每个包的 README 说明它的结构与测试。

## 许可

[Apache License 2.0](LICENSE)。
