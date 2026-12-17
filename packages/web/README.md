# @sumi/web

浏览器里的播放器：把 `@sumi/core` 的引擎、浏览器的存储、音频和界面接在一起。界面用 effect/ui 写成，每个部分都可以替换；界面文字有 16 种语言。规格见 SPEC.md 第 8、9 节。

```ts
import { run, Textbox } from "@sumi/web"
import "@sumi/web/theme.css"
import { stories, updates } from "virtual:sumi/stories"   // @sumi/vite
import game from "./game.ts"
import { MyTextbox } from "./MyTextbox.ts"                 // 游戏自己的文本框，按 Textbox 的契约写

run(document.body, {
  game,
  stories,
  updates,                                                  // 热更新：新剧本回放到玩家所在的位置
  translations: { ja: () => import("../locales/ja/story.json").then((m) => m.default) },
  features: Textbox.toLayer(MyTextbox)                      // 可选：替换默认的部件
})
```

页面地址带 `?start=<目标>`（如 `start.md#车来了`）时从那里开始新游戏，VS Code 的「从此处试玩」用的就是它。

## 定制

由浅到深三层：

1. 只改 CSS：默认样式都是 `theme.css` 里的 CSS 变量与级联层。
2. 替换部件：`Stage`、`Textbox`、`Choices`、`QuickMenu`、`SavesScreen`、`BacklogScreen`、`SettingsScreen`、`TitleScreen` 都是 `Feature.Service`，props 与 events 是 core 的 Schema。按契约写一个新的，用 `features` 传入（几个用 `Layer.merge` 合起来）；契约不符时编译失败。部件可以单独用 `HtmlScene` 测试，不需要引擎和剧本。
3. 不用 `Player`：直接驱动 `Engine`，`EngineView`、`SaveSlots`、`Localization` 等服务照样可用。

## 结构

```
src/
  index.ts            公开 API
  run.ts              run 与 layer：挂载播放器，接上引擎、存储、音频、语言、热更新、?start=
  domain/             Data：Intent、Messages（界面文字的 Schema 与格式化）、Locale（语言匹配）、
                      Language、Preferences、SaveFile（导出的存档）、Saves、Notice
  components/         effect/ui 组件：Player（根）与各个可替换的部件
  engine/             EngineView、SaveSlots：引擎状态给界面用的形状
  localization/       Localization（选语言）、PreferredLanguages（浏览器与设置）、CurrentLocalization
  preferences/        PreferencesStore（存储）与 CurrentPreferences（查询）
  saves/              SaveFiles：存档的导出与导入
  resume/             ResumeStore：整页刷新前后保持位置
  audio/              Audio：背景音乐与音效
  locales/            每种语言一个目录（messages.ts），按需加载；bootstrap.ts 是启动失败的提示
  theme/sumi.css      默认样式
```

存档与设置在 IndexedDB 里（`sumi/<gameId>/` 之下），单文件游戏从 `file://` 打开时也一样；换浏览器或换机器时导出成 `<gameId>.sumisave.json` 再导入。

浏览器端只用 Web 平台 Baseline「广泛可用」的功能，不加 polyfill（SPEC.md 8.4）。

## 语言

剧本的语言与界面的语言分开选，依据同一个列表：设置里选的语言，加上浏览器的 `navigator.languages`。剧本在原文与各译文中选，界面在 16 个目录中选（都不合适时用 `en-US`）；所以读日语的玩家在没有日译的中文游戏里，看到日语界面和中文剧本。匹配用 `Intl.Locale.maximize`：`zh-TW` 读 `zh-Hant`，`pt-PT` 读 `pt-BR`，`ar-EG` 读 `ar-SA`。方向由文字决定，数字、复数、日期都经 `Intl`。新增或替换界面语言用 `run` 的 `catalogs`。

## 测试

不需要浏览器：部件用 effect/ui 的 `HtmlScene` 渲染，播放器在 `@sumi/core/testing` 的引擎上运行（TestHost + TestClock）。

- `features`：每个部件的标记与事件，剧本文字带剧本的语言与方向，数字按界面语言写；`withFeatures` 用游戏给的部件替换默认的，`run` 接受一个或几个部件的 Layer（由编译器检查）。
- `player`：从标题画面玩到存档、读档；回滚；在任何键盘布局上按 A 所在的键切换自动，输入法组字时不算；导出与导入存档；设置（含语言）的保存与立即生效；阿拉伯语读者从右到左、阿拉伯-印度数字；日语界面配中文剧本；英语界面。
- `locales`：16 个目录都能按 Schema 解码、没有多余的键，复数形式恰是该语言的类别，占位符与 `en-US` 一致；格式化；语言匹配与方向。
- `services`：偏好的存储，存档的导出与导入。

在真实浏览器中运行的部分由 `@sumi/vite` 与 demo 的测试负责。
