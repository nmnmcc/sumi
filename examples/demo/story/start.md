---
cast: [阿遥]
---

# 末班车

```ts
import { "#留下" as 留下 } from "./ending.md"

/** 离末班车进站还有几分钟。 */
const 还剩 = (等了: number) => Math.max(0, 40 - 等了)
```

## 站台

![夜里的站台](bg/platform.svg)

`bgm(new URL("audio/rain.wav", import.meta.url).href, { volume: 0.5 })`

山里的小站，只剩一盏灯还亮着。<!-- #sb5dyz -->

雨下得很大。口袋里有 `$.coins` 枚硬币，一张票要两枚。<!-- #oxikyf -->

`show(阿遥, "平静", "center")`

**阿遥**：你也在等末班车吗？<!-- #q2ki8f -->

**阿遥**（微笑）：我叫阿遥。离进站还有 `还剩($.waited)` 分钟呢。<!-- #9dia78 -->

> 她的伞在滴水，她却好像一点也不在意。<!-- #1ck73yf -->

- [和她聊聊](#)<!-- #1e306uy -->
  **阿遥**：我每个月都坐这班车回家。<!-- #xz6yrm -->

  `$.trust += 1`
- [问问站长车会不会晚点](#问站长 "call")<!-- #xa5g93 -->
- [去候车室避雨](./waiting-room.md)<!-- #cbxpuk -->

`$.waited += 10`

**阿遥**：雨好像小了一点。<!-- #cuukhz -->

[车来了](#车来了)

## 问站长

**？？？**：这么晚了，还有客人啊。<!-- #5s1hbo -->

**站长**：我是这儿的站长。山那边雨大，车要晚一会儿。<!-- #1xlqkqb -->

```ts
$.delay = yield* Sumi.random(5, 15)
```

**站长**：大概晚 `$.delay` 分钟吧。<!-- #14yh6m4 -->

`end()`

## 车来了

`show(阿遥, "平静", "left")`

`wait("1.5 seconds")`

`sfx(new URL("audio/bell.wav", import.meta.url).href)`

![远处的车灯](cg/lights.svg "cg")

远处亮起了车灯。<!-- #dfwjkt -->

`cg(null)`

**阿遥**（担心）：我的票……好像弄丢了。<!-- #iyl0xk -->

- [替她也买一张票](./ending.md#同路) `$.coins >= 4`<!-- #1ty0jx2 -->
- [陪她等雨停](#陪她) `$.trust >= 1`<!-- #1iowc2z -->
- [一个人上车](./ending.md#各自回家)<!-- #ty0bsr -->

## 陪她

**阿遥**：……谢谢你。<!-- #1i4adyx -->

`jump(留下)`
