/**
 * `sumi play`: the game as text in a terminal (SPEC.md 10). Each line is
 * printed when the player is asked to go on, the choices when asked to
 * choose; presentation (pictures, music, typewriter) is left out and saves
 * are kept in memory only.
 */
import { Project } from "@sumi/compiler/project"
import { Engine, type Language, type ViewModel } from "@sumi/core"
import * as Testing from "@sumi/core/testing"
import { Effect, FileSystem, Layer, Option, Path, Terminal } from "effect"
import { Command, Flag } from "effect/cli"
import { KeyValueStore } from "effect/persistence"
import { NoTranslation, StoryFailed } from "../domain/Problems.ts"
import { GameModules } from "../loading/GameModules.ts"
import * as TranslationFiles from "../translation/TranslationFiles.ts"
import { gameLayer, projectFlag } from "./project.ts"

const help = "Enter: go on · a number: choose · b: back · q: quit"

const said = (line: NonNullable<ViewModel["textbox"]>) =>
  line.speaker === null ? line.text : `${line.speaker.name}: ${line.text}`

/**
 * The whole number `input` is, in the digits of `locale` (as the choices are
 * numbered) or in ASCII digits; `null` if it is not one.
 */
export const wholeNumber = (input: string, locale: string): number | null => {
  const format = new Intl.NumberFormat(locale, { useGrouping: false })
  const digits = new Map(Array.from({ length: 10 }, (_, d) => [format.format(d), `${d}`]))
  const ascii = [...input.trim()].map((char) => digits.get(char) ?? char).join("")
  return /^[0-9]+$/.test(ascii) ? Number(ascii) : null
}

/** The language `locale` from the project's translation into it. */
const language = Effect.fn("play.language")(function*(locale: string) {
  const project = yield* Project
  const path = yield* Path.Path
  const fs = yield* FileSystem.FileSystem
  const tag = Intl.getCanonicalLocales(locale)[0]!
  const file = TranslationFiles.fileOf(path, project.options.projectRoot, tag)
  if (!(yield* fs.exists(file))) {
    return yield* new NoTranslation({ locale: tag, file: path.relative(path.resolve("."), file) })
  }
  return { locale: tag, translation: yield* TranslationFiles.read(file) } satisfies Language
})

/** Answers what the game waits for from the terminal until it ends, fails, or the player quits. */
const session = Effect.fn("play.session")(function*(from: Option.Option<string>) {
  const engine = yield* Engine
  const terminal = yield* Terminal.Terminal
  const show = (text: string) => terminal.display(`${text}\n`)
  const ask = Effect.flatMap(terminal.display("› "), () => terminal.readLine)

  yield* engine.start(Option.getOrUndefined(from))
  yield* show(`${(yield* engine.current).title}\n${help}\n`)
  let printed: ViewModel["textbox"] = null
  while (true) {
    const view = yield* Testing.settled
    const line = view.textbox
    // A line is printed when the player is asked to go on past it (again,
    // after going back); a menu shows under the line before it, printed already.
    if (line !== null && (view.phase === "waitAdvance" || line.lineId !== printed?.lineId || line.text !== printed.text)) {
      yield* show(said(line))
      printed = line
    }
    if (view.phase === "ended") return yield* show("(The end)")
    if (view.phase === "error") {
      const error = view.error!
      return yield* new StoryFailed({ message: error.target === null ? error.message : `${error.target}: ${error.message}` })
    }
    const menu = view.menu
    if (view.phase === "waitChoice" && menu !== null) {
      yield* Effect.forEach(menu.choices, (choice, i) =>
        show(`  ${(i + 1).toLocaleString(view.locale)}. ${choice.text}${choice.enabled ? "" : " (×)"}`))
    }
    const input = (yield* ask).trim()
    if (input === "q") return
    if (input === "b") {
      if (view.canRollback) {
        printed = null
        yield* engine.rollback()
      }
      continue
    }
    const choice = wholeNumber(input, view.locale)
    if (menu !== null && choice !== null && menu.choices[choice - 1]?.enabled === true) {
      yield* engine.choose(choice - 1)
    } else if (menu === null && input === "") {
      yield* engine.advance
    } else {
      yield* show(help)
    }
  }
  // Input ended (Ctrl+D): end the prompt's line.
}, Effect.catchTag("QuitError", () =>
  Effect.gen(function*() {
    const terminal = yield* Terminal.Terminal
    yield* terminal.display("\n")
  })))

export const play = Command.make("play", {
  project: projectFlag,
  from: Flag.String("from").pipe(
    Flag.withDescription("Where to start instead of the game's start: file.md or file.md#label"),
    Flag.optional
  ),
  locale: Flag.String("locale").pipe(
    Flag.withAlias("l"),
    Flag.withDescription("Play in a translation, from locales/<locale>/story.json"),
    Flag.optional
  ),
  seed: Flag.Int("seed").pipe(Flag.withDescription("Seed of the game's randomness"), Flag.optional)
}, Effect.fn("play")(function*({ from, locale, seed }) {
  const modules = yield* GameModules
  const game = yield* modules.game
  const stories = yield* modules.stories
  const engine = Engine.layer(game, stories, {
    ...Option.match(seed, { onNone: () => ({}), onSome: (seed) => ({ seed }) }),
    ...Option.isSome(locale) ? { language: yield* language(locale.value) } : {},
    instant: true
  }).pipe(Layer.provide(KeyValueStore.layerMemory))
  yield* session(from).pipe(Effect.provide(engine))
})).pipe(
  Command.withDescription("Play the game as text in the terminal"),
  Command.provide(({ project }) => gameLayer(project))
)
