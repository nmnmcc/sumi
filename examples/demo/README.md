# 末班车（demo）

Sumi 的示例游戏：山里的小站，雨夜，最后一班车。剧本用简体中文写成，带英语、日语、阿拉伯语译文；五个结局，用到了 Sumi 的大部分写法：台词与说话人、表情、背景与立绘、音乐与音效、带条件的选项、`call`、跨文件的链接、剧本里的 TypeScript。

```sh
pnpm dev                       # Vite dev 服务器：改剧本即时更新
pnpm build                     # dist/index.html：一个文件，双击即可游玩
pnpm check                     # sumi check：剧本与代码的全部问题
pnpm explore                   # sumi explore：走遍所有分支
pnpm play --locale ja          # 在终端里玩（日语）
pnpm test
```

## 文件

```
story/                剧本：start.md（站台）→ waiting-room.md（候车室）→ ending.md（结局）
  bg/ cg/ audio/      剧本里引用的图片与声音
src/
  game.ts             游戏定义：状态（Schema）、角色与立绘、起点
  main.ts             页面：@sumi/web 的播放器，加载 locales/ 里的全部译文
  art/                立绘
locales/<标签>/story.json   译文，用 sumi i18n extract 生成和更新
tsconfig.json         contentMappers 里的 @sumi/content-mapper：编辑器与 tsc 把剧本当 TypeScript 检查
vite.config.ts        @sumi/vite
```

## 测试

- `story`：无头运行（`@sumi/core/testing`）。每条路线都走到结局、每个标签都走到；硬币与信任这两个条件确实决定选项；每份译文完整、对得上现在的原文、不缺占位符，并且游戏能用它读下去。
- `e2e`：构建单文件游戏，在真实的 Chrome 与 Firefox 中从 `file://` 打开：台词、推进、选择、存档；关掉页面再打开后读档，画面上的每张图片都加载成功；导出的存档在另一个浏览器里读档（Chrome → Firefox，Firefox → Chrome）。再以不同读者的语言打开：`ja-JP` 读者看到日语界面与日语剧本，`ar-EG` 读者看到阿拉伯语、从右到左、阿拉伯-印度数字，`fr-FR` 读者看到法语界面与中文原文（没有法译，不退到英语）。
