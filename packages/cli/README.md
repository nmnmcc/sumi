# @sumi/cli

`sumi` 命令：检查、探索、翻译和试玩一个 Sumi 游戏，都在终端里，不需要浏览器和 Vite。规格见 SPEC.md 第 10 节。

每个命令都有 `--project` / `-p`（tsconfig，默认 `./tsconfig.json`）。失败时把原因写到 stderr，退出码 1。

```sh
$ sumi check
No problems.

$ sumi explore
Endings reached: 5
Labels reached: 8 of 8

$ sumi play --locale en-US
The Last Train
Enter: go on · a number: choose · b: back · q: quit

A small station in the mountains. Only one lamp is still lit.
› It’s pouring. You have 3 coins in your pocket; a ticket costs two.
› Ayao: Are you waiting for the last train too?
```

| 命令 | 作用 |
| --- | --- |
| `sumi check [--pretty]` | TypeScript 对剧本与代码的全部诊断，加上只有编译器看得到的 warning 与不存在的图片，报在 Markdown 的行列上，格式与 `tsc` 相同。有 error 时退出码 1。 |
| `sumi explore [--depth N]` | 走遍所有分支（默认深 6 层选项）：结局数、没走到的标签、失败的路径（选项序号）。有失败时退出码 1。 |
| `sumi i18n extract --locale <标签>` | 生成或更新 `locales/<标签>/story.json`：文字按读者遇到的顺序排列，保留已有译文，列出原文改过、要核对的条目和已经不存在的条目。 |
| `sumi ids pin` | 给没有显式 ID 的台词写入 `<!-- #id -->`（值就是当前的 ID）。送翻译、录音之前先固定。 |
| `sumi play [--from <目标>] [--locale <标签>] [--seed N]` | 在终端里玩：回车继续，数字选择（也认译文语言的数字），`b` 回滚，`q` 退出。`--from start.md#车来了` 从某个标签开始。 |

`check` 用 TypeScript 的 API 逐文件取诊断，所以不受 `tsc` 中“Content Mapper 的诊断压住全部类型错误”的影响（SPEC.md 第 3 节）。剧本经 `module.registerHooks` 在 Node 中直接加载，因此 `src/game.ts` 不能依赖 Vite 专有的功能。不做静态的“不可达标签”检查：剧本代码可以跳到任意目标，没走到的标签由 `explore` 实际跑出来。

## 结构

```
src/
  bin.ts                入口
  index.ts              给其他工具用：诊断、提取译文
  domain/Problems.ts    失败（Schema.TaggedError）与给用户看的说明
  commands/             每个命令一个文件；sumi.ts 组合；project.ts 是共用的 --project
  checking/Diagnostics.ts   TS 与编译器的诊断，统一成 TS 诊断的形状
  loading/GameModules.ts    在 Node 中加载游戏与剧本（作用域内注册 load 钩子）
  translation/
    Extraction.ts       纯函数：按阅读顺序列出文字，与已有译文合并
    TranslationFiles.ts 读写 locales/<标签>/story.json
```

## 测试

- `cli`：在 fixture 游戏的副本里以 `node src/bin.ts` 真实运行每个命令（真实的 TypeScript 与 Node 模块加载），核对输出与退出码：剧本与代码里的类型错误、缺失的图片、warning 落在 Markdown 的行列上；探索到的结局与失败路径；提取、翻译、改台词、删台词之后再提取；固定 ID 后项目仍能通过检查；脚本输入的试玩（含阿拉伯文译文与数字）、从标签开始、剧情失败。
- `units`：译文合并、阅读顺序、数字输入、诊断位置的换算。
