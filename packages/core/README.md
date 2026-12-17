# @sumi/core

Sumi 的运行时：执行编译后的剧本，维护视图模型，用确定性回放实现存档、读档、回滚和热重载。本包不依赖 DOM。

## 结构

按 Interface / Data / Service 划分（规则见 SPEC.md 0.1），依赖只能从下往上：`domain` ← `story` ← `engine` ← `testing`。

```
src/
  index.ts          @sumi/core：宿主和 src/game.ts 使用
  domain/           Data：Schema、错误、纯函数，只 import domain/ 和第三方包
    Scene.ts          舞台、立绘、文本框、回看，以及场景的纯函数变换（文字都是语言中立的 Text）
    View.ts           引擎状态，以及按当前语言生成的视图模型（core → UI）
    Save.ts           输入、检查点、存档；SaveError 及其 reason
    Timeline.ts       回放时间线
    Story.ts          编译产物的形状、Next / Jump、target 语法；StoryError 及其 reason
    StoryIndex.ts     target → 标签，fall-through 的顺序
    StoryEvent.ts     剧本事件
    Text.ts           文字（id、模板、参数）、译文、按语言格式化、字素
    Settings.ts       呈现设置
    Character.ts      角色定义（interface：带表情名的类型信息）
    Game.ts           游戏定义（interface：含 Schema 与 Layer）
  story/            @sumi/core/story：编译后剧本所依赖的一切
    Director.ts       Service：剧本代码唯一依赖的服务
    prelude.ts        不带前缀的舞台指令（show、bg、goto……）
    names.ts          @sumi/core/names：prelude 名单，编译器也会读取
    index.ts          story()、say、menu、run……
  engine/
    Engine.ts         Service：宿主驱动的引擎
    Session.ts        一次剧本运行，即 Director 的实现，回放就在这里
  testing/          @sumi/core/testing：无头引擎、play、explore
```

## 回放是怎么做的

- 每次等待玩家（台词、菜单）都是一个**持久化等待**。时间线里已经记录了这一步的输入，就直接取用；没有记录，就等 UI 输入，再把输入记下来。所以“回放中”不是一个状态开关，只取决于当前这一步有没有日志。
- 处于回放中时，场景变化不推送给 UI，动画和打字机不播放，事件不发出。到达第一个“现场”的步骤后，自动切换为正常呈现。
- 每进入一个顶层标签记一个检查点，内容是：`$` 按 State Schema 编码的结果、场景、随机种子、步数。标签体在 `Random.withSeed(seed)` 下运行；下一个标签的种子在本标签末尾抽取。因此从任意检查点回放，看到的随机数都一样。
- 读档、回滚、热重载都归结为同一个操作：选一个检查点，截断日志，用新会话替换旧会话（`FiberHandle`）。
- 标签之间的跳转通过 `Effect.flatMap` 尾递归实现，长剧本也不会积累调用帧。`call` 在同一个 fiber 里嵌套运行一条子链。

## 宿主怎么用

```ts
import { Engine } from "@sumi/core"
import { BrowserKeyValueStore, IndexedDb } from "@effect/platform-browser"

const EngineLive = Engine.layer(game, stories, { language: { locale: "ja", translation: japanese } }).pipe(
  Layer.provide(BrowserKeyValueStore.layerIndexedDb({ database: "sumi" })),
  Layer.provide(IndexedDb.layerWindow)
)
// engine.view：视图模型的 Stream；engine.events：音效、语音等事件
// 意图：start / advance / choose / rollback / setMode / setLanguage / save / load / reload
```

`Engine.layer` 的选项（`EngineOptions`）：

- `language`：显示用的语言，不给就是剧本原文的语言。
- `seed`：新游戏的随机种子；`settings`：打字机速度、默认转场时长等呈现设置。
- `instant`：台词整句出现，转场与 `wait()` 立即结束。给没有画面的运行用（测试、`sumi play`），否则每遇到一次都要按真实时间等待。
- `assets`：存档里素材的名字（`AssetNames`）。检查点记着背景、音乐的地址，而单文件游戏的素材是只在当前页面有效的 Blob URL；`assets` 把它们换成长久的名字再存，读档时换回来。`@sumi/web` 在单文件游戏中自动提供。

## 语言

剧本、场景和存档里的文字都是 `Text { id, template, args }`，不属于任何一种语言；引擎生成视图模型时才按当前语言（`Language { locale, translation }`）格式化：取译文的模板（没有就用原文），数字按该语言写，打字机按字素推进。所以 `setLanguage` 之后，已经显示的台词、回看、菜单和存档预览都会换成新语言。哪种语言合适由宿主决定（`@sumi/web` 的 `Localization`，SPEC.md 9）。

剧本代码只能使用 `Director` 加上游戏 `layer` 里提供的服务（插件）；超出这个范围，类型检查就会报错。

## 测试

```ts
const TestGame = Testing.layer(game, stories)     // 无头引擎（instant），可带 language、seed

const report = yield* Testing.explore(stories)   // 遍历所有分支：结局、失败的路径、走到与没走到的标签
const view = yield* Testing.play(["advance", 2, "advance"])
```

`$` 是剧本代码可以直接修改的普通对象（`$.love += 1`），这是写作体验所需的唯一例外。它只在单个会话 fiber 内被修改，每个检查点都会经 Schema 编码快照。
