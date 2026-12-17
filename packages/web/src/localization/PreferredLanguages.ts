/** The languages the player reads, most preferred first, as BCP 47 tags. */
import { Context, Effect, Layer, Stream } from "effect"

export class PreferredLanguages extends Context.Service<PreferredLanguages, {
  /** The current list, then each change. */
  readonly changes: Stream.Stream<ReadonlyArray<string>>
}>()("@sumi/web/localization/PreferredLanguages") {
  /** The browser's: `navigator.languages`, again after every `languagechange`. */
  static readonly layerNavigator: Layer.Layer<PreferredLanguages> = Layer.sync(PreferredLanguages, () =>
    PreferredLanguages.of({
      changes: Stream.merge(
        Stream.fromEffect(Effect.sync(() => navigator.languages)),
        Stream.map(Stream.fromEventListener(window, "languagechange"), () => navigator.languages)
      )
    }))

  /** A fixed list, for tests and hosts that know the player's languages. */
  static readonly layer = (languages: ReadonlyArray<string>): Layer.Layer<PreferredLanguages> =>
    Layer.succeed(PreferredLanguages, PreferredLanguages.of({ changes: Stream.concat(Stream.succeed(languages), Stream.never) }))
}
