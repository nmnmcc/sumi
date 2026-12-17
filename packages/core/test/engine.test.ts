import { assert, describe, it } from "@effect/vitest"
import { Effect, Fiber, Layer, Option, Stream } from "effect"
import { TestClock } from "effect/testing"
import { Engine, type SaveError, type ViewModel } from "../src/index.ts"
import * as Text from "../src/domain/Text.ts"
import * as View from "../src/domain/View.ts"
import * as Sumi from "../src/story/index.ts"
import { transition, wait } from "../src/story/prelude.ts"
import * as Testing from "../src/testing/index.ts"
import { a, b, game, stories } from "./fixture.ts"

const TestEngine = Testing.layer(game, stories)

const text = (view: ViewModel) => view.textbox?.text ?? null

/** Morning, Hello, coins, menu: Talk, Hi (in the call). */
const toRolled = Testing.play(["advance", "advance", "advance", 2, "advance"])

describe("playthrough", () => {
  it.effect("shows lines, stage and menus, and ends", () =>
    Effect.gen(function*() {
      const engine = yield* Engine
      yield* engine.start()

      let view = yield* Testing.settled
      assert.strictEqual(view.phase, "waitAdvance")
      assert.strictEqual(text(view), "Morning.")

      view = yield* Testing.play(["advance"])
      assert.strictEqual(text(view), "Hello!")
      assert.deepStrictEqual(view.textbox?.speaker, { name: "Alice", color: "#f66" })
      assert.strictEqual(view.stage.bg?.src, "bg/room.png")
      assert.deepStrictEqual(view.stage.sprites, [
        { id: "alice", name: "Alice", expr: "smile", src: "alice/smile.png", at: 0.25, z: 0 }
      ])

      view = yield* Testing.play(["advance"])
      assert.strictEqual(text(view), "You have 50 coins.")
      // `sad` has no art yet: the sprite stays on stage as a placeholder.
      assert.deepStrictEqual(view.stage.sprites.map((s) => [s.expr, s.src]), [["sad", null]])

      view = yield* Testing.play(["advance"])
      assert.strictEqual(view.phase, "waitChoice")
      assert.deepStrictEqual(view.menu?.choices, [
        { text: "Lend", enabled: true },
        { text: "Shop", enabled: false },
        { text: "Talk", enabled: true }
      ])

      // A disabled choice is ignored.
      yield* engine.choose(1)
      assert.strictEqual((yield* engine.current).phase, "waitChoice")

      view = yield* Testing.play([2])
      assert.strictEqual(text(view), "Hi")
      view = yield* Testing.play(["advance"])
      // Numbers are formatted for the locale: en-US groups thousands with commas.
      assert.match(text(view) ?? "", /^Rolled \d{1,3}(,\d{3})*\.$/)
      view = yield* Testing.play(["advance"])
      assert.strictEqual(text(view), "Shop.")
      view = yield* Testing.play(["advance"])
      assert.strictEqual(text(view), "Love 1.")
      assert.strictEqual(view.textbox?.variant, "quote")
      view = yield* Testing.play(["advance"])
      assert.strictEqual(view.phase, "ended")
      assert.deepStrictEqual(
        view.backlog.map((entry) => entry.text).slice(0, 4),
        ["Morning.", "Hello!", "You have 50 coins.", "Hi"]
      )
    }).pipe(Effect.provide(TestEngine)))

  it.effect("jump() leaves a label from inline code", () =>
    Effect.gen(function*() {
      const engine = yield* Engine
      yield* engine.start()
      const view = yield* Testing.play(["advance", "advance", "advance", 0, "advance"])
      assert.strictEqual(text(view), "Love 2.")
    }).pipe(Effect.provide(TestEngine)))

  it.effect("starts at any target", () =>
    Effect.gen(function*() {
      const engine = yield* Engine
      yield* engine.start("a.md#shop")
      assert.strictEqual(text(yield* Testing.settled), "Shop.")
    }).pipe(Effect.provide(TestEngine)))

  it.effect("stops back to idle: empty stage, normal mode, nothing to save or roll back", () =>
    Effect.gen(function*() {
      const engine = yield* Engine
      yield* engine.start()
      yield* Testing.play(["advance"])
      yield* engine.setMode("auto")
      yield* engine.stop
      assert.deepStrictEqual(
        yield* engine.current,
        View.localize(Text.title(game.title))(View.initial, { locale: "en-US", translation: {} })
      )
      assert.isTrue(Option.isNone(yield* engine.snapshot))
      // Nothing is waiting for an answer any more.
      yield* engine.advance
      assert.strictEqual((yield* engine.current).phase, "idle")
      // A new game starts as usual.
      yield* engine.start()
      assert.strictEqual(text(yield* Testing.settled), "Morning.")
    }).pipe(Effect.provide(TestEngine)))

  it.effect("an unknown target fails the story with a located error", () =>
    Effect.gen(function*() {
      const engine = yield* Engine
      yield* engine.start("nowhere.md")
      const view = yield* Testing.settled
      assert.strictEqual(view.phase, "error")
      assert.strictEqual(view.error?.target, "nowhere.md")
    }).pipe(Effect.provide(TestEngine)))

  it.effect("story code that throws fails the story at its label", () =>
    Effect.gen(function*() {
      const engine = yield* Engine
      const broken = Sumi.story(game, {
        fileKey: "broken.md",
        labels: {
          boom: function*() {
            yield* Sumi.narrate(Sumi.t("x", "before"))
            throw new Error("boom")
          }
        }
      })
      yield* engine.reload({ ...stories, "broken.md": broken })
      yield* engine.start("broken.md")
      const view = yield* Testing.play(["advance"])
      assert.strictEqual(view.phase, "error")
      assert.strictEqual(view.error?.target, "broken.md#boom")
      assert.include(view.error?.message, "boom")
    }).pipe(Effect.provide(TestEngine)))
})

describe("saves", () => {
  const reasonOf = <A, R>(effect: Effect.Effect<A, SaveError, R>) =>
    Effect.flip(effect).pipe(Effect.map((error) => error.reason._tag))

  it.effect("fail with a reason the host can tell apart", () =>
    Effect.gen(function*() {
      const engine = yield* Engine
      assert.strictEqual(yield* reasonOf(engine.save("one")), "NothingToSave")
      assert.strictEqual(yield* reasonOf(engine.load("none")), "EmptySlot")
      yield* engine.start()
      const save = yield* Effect.flatMap(engine.snapshot, Effect.fromOption)
      assert.strictEqual(yield* reasonOf(engine.restore({ ...save, gameId: "other" })), "OtherGame")
    }).pipe(Effect.provide(TestEngine)))
})

describe("saves name assets", () => {
  /** A host whose assets have lasting names `@<path>`, and URLs `<path>` in this page. */
  const assets = { nameOf: (url: string) => `@${url}`, urlOf: (name: string) => name.replace(/^@/, "") }

  it.effect("as the host names them, and loading finds their URLs again", () =>
    Effect.gen(function*() {
      const saved = yield* Effect.gen(function*() {
        const engine = yield* Engine
        yield* engine.start()
        // Lend: b.md#lend begins with the room on screen, so its checkpoint holds it.
        const shown = yield* Testing.play(["advance", "advance", "advance", 0])
        assert.strictEqual(shown.stage.bg?.src, "bg/room.png")
        return yield* Effect.flatMap(engine.snapshot, Effect.fromOption)
      }).pipe(Effect.provide(Testing.layer(game, stories, { assets })))
      assert.deepStrictEqual(saved.checkpoint.scene.stage.bg, { src: "@bg/room.png" })

      const loaded = Effect.gen(function*() {
        const engine = yield* Engine
        yield* engine.restore(saved)
        return (yield* Testing.settled).stage.bg?.src
      })
      assert.strictEqual(yield* loaded.pipe(Effect.provide(Testing.layer(game, stories, { assets }))), "bg/room.png")
      // A host without names keeps what the save says.
      assert.strictEqual(yield* loaded.pipe(Effect.provide(TestEngine)), "@bg/room.png")
    }))
})

describe("replay", () => {
  it.effect("load restores exactly what was saved", () =>
    Effect.gen(function*() {
      const engine = yield* Engine
      yield* engine.start()
      const saved = yield* toRolled
      yield* engine.save("one")
      yield* Testing.play(["advance", "advance"])
      yield* engine.load("one")
      const loaded = yield* Testing.settled
      assert.deepStrictEqual(loaded, saved)
      const slots = yield* engine.saves
      assert.deepStrictEqual(slots.map((s) => [s.slot, s.preview]), [["one", text(saved)]])
    }).pipe(Effect.provide(TestEngine)))

  it.effect("rollback steps back through inputs and across labels", () =>
    Effect.gen(function*() {
      const engine = yield* Engine
      yield* engine.start()
      const rolled = yield* toRolled

      yield* engine.rollback()
      assert.strictEqual(text(yield* Testing.settled), "Hi")

      yield* engine.rollback(10)
      const first = yield* Testing.settled
      assert.strictEqual(text(first), "Morning.")
      assert.isFalse(first.canRollback)

      // The same choices replay to the same random number.
      const again = yield* Testing.play(["advance", "advance", "advance", 2, "advance"])
      assert.strictEqual(text(again), text(rolled))
    }).pipe(Effect.provide(TestEngine)))

  it.effect("random numbers survive save and load", () =>
    Effect.gen(function*() {
      const engine = yield* Engine
      yield* engine.start()
      const rolled = yield* toRolled
      const save = yield* Effect.flatMap(engine.snapshot, Effect.fromOption)
      yield* engine.start()
      yield* engine.restore(save)
      assert.strictEqual(text(yield* Testing.settled), text(rolled))
    }).pipe(Effect.provide(TestEngine)))

  it.effect("reload swaps story code and keeps the position", () =>
    Effect.gen(function*() {
      const engine = yield* Engine
      yield* engine.start()
      yield* Testing.play(["advance", "advance", "advance", 2])
      yield* engine.reload({ "a.md": a, "b.md": b("Hey") })
      assert.strictEqual(text(yield* Testing.settled), "Hey")
    }).pipe(Effect.provide(TestEngine)))

  it.effect("reload stops replaying where the log no longer fits", () =>
    Effect.gen(function*() {
      const engine = yield* Engine
      yield* engine.start()
      const diverged = yield* engine.events.pipe(
        Stream.filter((e) => e._tag === "Diverged"),
        Stream.runHead,
        Effect.forkChild({ startImmediately: true })
      )
      yield* toRolled
      // The new `start` opens with a two-item menu where the log has an advance.
      const twoChoices = {
        anchor: "start",
        body: function*() {
          yield* Sumi.menu([Sumi.choice(Sumi.t("x", "Left")), Sumi.choice(Sumi.t("y", "Right"))])
          return Sumi.goto("a.md#after")
        }
      }
      yield* engine.reload({
        "a.md": { ...a, labels: a.labels.map((label) => label.anchor === "start" ? twoChoices : label) },
        "b.md": b()
      })
      const view = yield* Testing.settled
      assert.strictEqual(view.phase, "waitChoice")
      assert.strictEqual(view.menu?.choices.length, 2)
      assert.isTrue(Option.isSome(yield* Fiber.join(diverged)))
    }).pipe(Effect.provide(TestEngine)))
})

describe("presentation", () => {
  const Live = Testing.layer(game, stories, { instant: false, settings: { textSpeed: 10, transitionMs: 400 } })

  const pauses = {
    "w.md": Sumi.story(game, {
      fileKey: "w.md",
      anchors: [""],
      labels: {
        "": function*() {
          yield* Sumi.run(wait("5 seconds"))
          yield* Sumi.run(transition("fade", 800))
          yield* Sumi.narrate(Sumi.t("w.md:1", "After."))
        }
      }
    })
  }

  it.effect("pauses take time while someone watches", () =>
    Effect.gen(function*() {
      const engine = yield* Engine
      yield* engine.start("w.md")
      yield* TestClock.adjust("5 seconds")
      // The wait is over; the transition has begun, and takes its time.
      yield* engine.view.pipe(Stream.filter((view) => view.stage.transition?.kind === "fade"), Stream.runHead)
      assert.strictEqual((yield* engine.current).phase, "running")
      yield* TestClock.adjust("800 millis")
      assert.strictEqual(text(yield* Testing.settled), "After.")
    }).pipe(Effect.provide(Testing.layer(game, pauses, { instant: false, settings: { textSpeed: Infinity } }))))

  it.effect("pauses take no time in an instant engine", () =>
    Effect.gen(function*() {
      const engine = yield* Engine
      yield* engine.start("w.md")
      assert.strictEqual(text(yield* Testing.settled), "After.")
    }).pipe(Effect.provide(Testing.layer(game, pauses))))

  it.effect("typewriter reveals over time and a click completes it", () =>
    Effect.gen(function*() {
      const engine = yield* Engine
      yield* engine.start()
      assert.strictEqual((yield* engine.current).textbox?.revealed, 0)
      yield* TestClock.adjust("350 millis")
      assert.strictEqual((yield* engine.current).textbox?.revealed, 3)
      yield* engine.advance
      const view = yield* Testing.settled
      assert.strictEqual(view.phase, "waitAdvance")
      assert.strictEqual(view.textbox?.revealed, "Morning.".length)
    }).pipe(Effect.provide(Live)))

  it.effect("skip mode advances until a menu", () =>
    Effect.gen(function*() {
      const engine = yield* Engine
      yield* engine.start()
      yield* engine.setMode("skip")
      const menu = yield* engine.view.pipe(
        Stream.filter((v) => v.phase === "waitChoice"),
        Stream.runHead,
        Effect.forkChild({ startImmediately: true })
      )
      yield* TestClock.adjust("10 seconds")
      const view = Option.getOrThrow(yield* Fiber.join(menu))
      assert.strictEqual(view.mode, "skip")
      assert.strictEqual(view.menu?.choices.length, 3)
    }).pipe(Effect.provide(Live)))
})

describe("explore", () => {
  it.effect("walks every branch and reports coverage", () =>
    Effect.gen(function*() {
      const report = yield* Testing.explore(stories)
      assert.strictEqual(report.failures.length, 0)
      assert.strictEqual(report.endings, 2)
      // b.md has an empty preamble that no path enters.
      assert.deepStrictEqual(report.unvisited, ["b.md#"])
      assert.include(report.visited, "b.md#chat")
      assert.include(report.visited, "b.md#lend")
    }).pipe(Effect.provide(TestEngine)))
})

describe("services", () => {
  it.effect("engine layer builds without a game layer", () =>
    Effect.gen(function*() {
      const engine = yield* Engine
      assert.strictEqual((yield* engine.current).phase, "idle")
    }).pipe(Effect.provide(Layer.fresh(TestEngine))))
})
