# @sumi/browser-testing

测试用的真实浏览器：本机安装的 Chrome（DevTools Protocol）与 Firefox（WebDriver BiDi），无头启动，每个 Layer 一份全新的配置。不依赖 Playwright、Puppeteer 或浏览器驱动程序，协议经 `effect/socket` 的 WebSocket 直接对话。不在 npm 发布，只给本仓库的测试用（单文件游戏、Vite 插件、demo、VS Code 插件的流程图页面）。

```ts
import { NodeServices } from "@effect/platform-node"
import { assert, layer } from "@effect/vitest"
import { Browser } from "@sumi/browser-testing"
import { Effect, Layer } from "effect"

layer(Layer.provideMerge(Browser.chrome({ languages: ["ar-EG", "en"] }), NodeServices.layer), { excludeTestServices: true })("game", (it) => {
  it.effect("starts", () =>
    Effect.gen(function*() {
      const page = yield* (yield* Browser).page
      yield* page.goto("file:///…/index.html")
      yield* page.waitFor(`document.querySelector(".sumi-textbox") !== null`)
      assert.strictEqual(yield* page.evaluate(`document.documentElement.dir`), "rtl")
    }).pipe(Effect.scoped))
})
```

- `Browser.chrome(options)` / `Browser.firefox(options)`：`languages` 必填，就是页面里的 `navigator.languages`（Chrome 用 `--accept-lang`，Firefox 用 `intl.accept_languages`），测试结果因此不随运行测试的机器的语言变。
- `browser.page`：一个新标签页，作用域结束时关闭。同一个浏览器的标签页共用配置，所以存储（IndexedDB 等）在关掉页面后还在，可以测“关掉再打开”。
- `Page`：`goto`、`evaluate`（表达式的值，Promise 会等待，经 JSON 传回）、`waitFor`（轮询到真值，默认 10 秒）、`console`（页面输出与抛出的错误，`级别: 文字`）。
- 可执行文件：`SUMI_CHROME` / `SUMI_FIREFOX`，否则 macOS 用 `/Applications` 下的默认位置，其他系统用 `PATH` 上的 `google-chrome` / `firefox`。
- 等待用真实时钟：测试要排除 TestClock（`excludeTestServices: true` 或 `it.live`）。

## 测试

两个浏览器各自：读给定的语言；打开文件、求值、等待、记录控制台，存储跨标签页保留。
