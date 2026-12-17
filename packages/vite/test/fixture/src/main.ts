/** Reports what the plugin tests check, as data attributes of the body. */
import { Effect, Stream } from "effect"
import { stories, updates } from "virtual:sumi/stories"
import "./style.css"

const room = new Image()
room.src = new URL("../story/bg/room.png", import.meta.url).href
await room.decode()
document.body.dataset.stories = Object.keys(stories).sort().join(",")
document.body.dataset.room = `${room.naturalWidth}x${room.naturalHeight}`
document.body.dataset.background = getComputedStyle(document.body).backgroundImage.slice(0, 10)

// Hot updates, in development: how many arrived, and the labels of the hall after the last.
Effect.runFork(Stream.runForEach(updates, (all) =>
  Effect.sync(() => {
    document.body.dataset.updates = String(Number(document.body.dataset.updates ?? 0) + 1)
    document.body.dataset.hall = all["day2/hall.md"]!.labels.map((label) => label.anchor).join(",")
  })))

document.body.dataset.ready = "true"
