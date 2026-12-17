/**
 * `sumi i18n extract --locale <tag>`: writes `locales/<tag>/story.json` with
 * every text of the game, keeping the translations already made, and lists
 * what a translator has to look at (SPEC.md 10).
 */
import { Project } from "@sumi/compiler/project"
import { Console, Effect, Path } from "effect"
import { Command, Flag } from "effect/cli"
import { LocaleUnusable } from "../domain/Problems.ts"
import { GameModules } from "../loading/GameModules.ts"
import { extract, sources } from "../translation/Extraction.ts"
import * as TranslationFiles from "../translation/TranslationFiles.ts"
import { gameLayer, projectFlag } from "./project.ts"

/** `tag` in canonical form (`pt-br` → `pt-BR`). */
const canonical = (tag: string) =>
  Effect.try({
    try: () => Intl.getCanonicalLocales(tag)[0]!,
    catch: () => new LocaleUnusable({ locale: tag, reason: "invalid" })
  })

const extractCommand = Command.make("extract", {
  project: projectFlag,
  locale: Flag.String("locale").pipe(
    Flag.withAlias("l"),
    Flag.withDescription("The language to translate into, as a BCP 47 tag (ja, pt-BR, ar-SA…)")
  )
}, Effect.fn("i18n extract")(function*({ locale }) {
  const project = yield* Project
  const path = yield* Path.Path
  const game = yield* (yield* GameModules).game
  const tag = yield* canonical(locale)
  if (tag === game.locale) return yield* new LocaleUnusable({ locale: tag, reason: "source" })

  const manifests = yield* Effect.forEach(yield* project.stories, (file) =>
    Effect.map(project.compile(file), (result) => result.manifest))
  const file = TranslationFiles.fileOf(path, project.options.projectRoot, tag)
  const result = extract(sources(game, manifests), yield* TranslationFiles.read(file))
  yield* TranslationFiles.write(file, result.translation)

  const entries = Object.values(result.translation)
  const translated = entries.filter((entry) => entry.text !== null).length
  yield* Console.log(`${path.relative(path.resolve("."), file)}: ${translated} of ${entries.length} texts translated.`)
  if (result.added.length > 0) yield* Console.log(`New: ${result.added.length}`)
  for (const { id, was, now } of result.changed) {
    yield* Console.log(`Changed since translated, shown as written until checked: ${id}\n  was: ${was}\n  now: ${now}`)
  }
  for (const { entry, id } of result.removed) {
    yield* Console.log(`No longer in the game, left out: ${id}\n  was: ${entry.source}${entry.text === null ? "" : `\n  translated: ${entry.text}`}`)
  }
  if (result.removed.some(({ entry }) => entry.text !== null)) {
    yield* Console.log("A line whose id is not pinned gets a new one when it is edited: `sumi ids pin` keeps them.")
  }
})).pipe(
  Command.withDescription("Write locales/<locale>/story.json with every text of the game, keeping translations made"),
  Command.provide(({ project }) => gameLayer(project))
)

export const i18n = Command.make("i18n").pipe(
  Command.withDescription("Translations"),
  Command.withSubcommands([extractCommand])
)
