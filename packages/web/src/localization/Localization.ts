/**
 * The languages the game is shown in, following the player's choice in the
 * settings or, without one, the browser's languages. One list of wanted
 * languages decides both: the story's language among the game's own and its
 * translations (the game's own when none fits), and the interface's among
 * the catalogs (`en-US` when none fits). The story's is handed to the engine,
 * the interface's is published for the player.
 */
import { Engine, type Game, Translation } from "@sumi/core"
import { Array as Arr, Context, Effect, Equivalence, Layer, Option, Schema, Stream, SubscriptionRef } from "effect"
import { autonyms, direction, negotiate } from "../domain/Locale.ts"
import type { Localized, Messages } from "../domain/Messages.ts"
import { type Catalog, catalogs as builtIn, fallback } from "../locales/index.ts"
import { PreferencesStore } from "../preferences/services/PreferencesStore.ts"
import { PreferredLanguages } from "./PreferredLanguages.ts"

/**
 * Loads the story's translation into one language, resolving to the
 * translation itself (a `story.json`, SPEC.md 9.1); for a JSON module, its
 * `default`.
 */
export type TranslationLoader = () => Promise<unknown>

export interface LocalizationOptions {
  /** Interface catalogs by locale (BCP 47), added to Sumi's or replacing one of them. */
  readonly catalogs?: Readonly<Record<string, Catalog>> | undefined
  /** The story's translations by locale; the game's own language needs none. */
  readonly translations?: Readonly<Record<string, TranslationLoader>> | undefined
}

export class Localization extends Context.Service<Localization, {
  readonly current: Effect.Effect<Localized>
  /** The current languages, then each change. */
  readonly changes: Stream.Stream<Localized>
}>()("@sumi/web/localization/Localization") {
  static readonly layer = (
    game: Game.Any,
    options: LocalizationOptions = {}
  ): Layer.Layer<Localization, never, Engine | PreferencesStore | PreferredLanguages> =>
    Layer.effect(Localization, make(game, options))
}

const make = Effect.fnUntraced(function*(game: Game.Any, options: LocalizationOptions) {
  const engine = yield* Engine
  const preferences = yield* PreferencesStore
  const preferred = yield* PreferredLanguages

  const catalogs: Readonly<Record<string, Catalog>> = { ...builtIn, ...options.catalogs }
  const translations = options.translations ?? {}
  const storyLocales = Arr.dedupe([game.locale, ...Object.keys(translations)])
  const names = autonyms(storyLocales)
  const languages = storyLocales.map((locale, i) => ({ locale, name: names[i]!, dir: direction(locale) }))

  const catalog = (locale: string): Effect.Effect<Messages> =>
    Effect.tryPromise(() => catalogs[locale]!()).pipe(
      Effect.catch((error) =>
        locale === fallback
          ? Effect.die(error)
          : Effect.logWarning(`The ${locale} interface could not be loaded; showing ${fallback}`, error).pipe(
            Effect.andThen(catalog(fallback))
          )
      )
    )

  const story = (locale: string) =>
    locale === game.locale
      ? Effect.succeed({ locale, translation: {} })
      : Effect.tryPromise(() => translations[locale]!()).pipe(
        Effect.flatMap(Schema.decodeUnknownEffect(Translation)),
        Effect.map((translation) => ({ locale, translation })),
        Effect.catch((error) =>
          Effect.as(
            Effect.logWarning(`The ${locale} translation could not be loaded; showing the game in ${game.locale}`, error),
            { locale: game.locale, translation: {} }
          )
        )
      )

  const localize = Effect.fnUntraced(function*(wanted: ReadonlyArray<string>) {
    const uiLocale = negotiate(wanted, Object.keys(catalogs)) ?? fallback
    const [language, messages] = yield* Effect.all(
      [story(negotiate(wanted, storyLocales) ?? game.locale), catalog(uiLocale)],
      { concurrency: "unbounded" }
    )
    yield* engine.setLanguage(language)
    return { ui: { locale: uiLocale, dir: direction(uiLocale), messages }, languages } satisfies Localized
  })

  const sameList = Arr.makeEquivalence(Equivalence.String)
  const wanted = Stream.zipLatest(Stream.map(preferences.changes, (p) => p.language), preferred.changes).pipe(
    Stream.map(([chosen, browser]): ReadonlyArray<string> => chosen === null ? browser : [chosen, ...browser]),
    Stream.changesWith(sameList)
  )

  const first = Option.getOrElse(yield* Stream.runHead(wanted), (): ReadonlyArray<string> => [])
  const ref = yield* SubscriptionRef.make(yield* localize(first))
  // A newer choice replaces one still loading.
  yield* Stream.concat(Stream.succeed(first), wanted).pipe(
    Stream.changesWith(sameList),
    Stream.drop(1),
    Stream.switchMap((next) => Stream.fromEffect(localize(next))),
    Stream.runForEach((localized) => SubscriptionRef.set(ref, localized)),
    Effect.forkScoped
  )

  return Localization.of({ current: SubscriptionRef.get(ref), changes: SubscriptionRef.changes(ref) })
})
