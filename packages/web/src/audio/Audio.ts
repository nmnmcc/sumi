/**
 * The game's music and sounds, played in the page: music follows the stage's
 * `bgm`, sounds follow the engine's `Sound` events, each at the player's
 * volume. Browsers start audio only once the page has had user activation
 * (a key press, a click, a tap), so music the browser refused starts again
 * on the next input after the page has it (`navigator.userActivation`).
 */
import { Engine, type Music, type StoryEvent } from "@sumi/core"
import { Context, Effect, Layer, Stream, SubscriptionRef } from "effect"
import type { Preferences } from "../domain/Preferences.ts"

export type Volumes = Pick<Preferences, "musicVolume" | "soundVolume" | "voiceVolume">

type Sound = Extract<StoryEvent, { readonly _tag: "Sound" }>

export class Audio extends Context.Service<Audio, {
  setVolumes(volumes: Volumes): Effect.Effect<void>
}>()("@sumi/web/audio/Audio") {
  static readonly layer: Layer.Layer<Audio, never, Engine> = Layer.effect(
    Audio,
    Effect.gen(function*() {
      const engine = yield* Engine
      const volumes = yield* SubscriptionRef.make<Volumes>({ musicVolume: 1, soundVolume: 1, voiceVolume: 1 })

      const music = new globalThis.Audio()
      music.loop = true
      let playing: string | null = null
      let refused = false
      let voice: HTMLAudioElement | null = null
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => {
          music.pause()
          voice?.pause()
        })
      )

      /** Whether the browser let it play. */
      const play = (element: HTMLAudioElement) => Effect.promise(() => element.play().then(() => true, () => false))

      const follow = Effect.fnUntraced(function*(bgm: Music | null, current: Volumes) {
        if (bgm === null) {
          music.pause()
          playing = null
          return
        }
        music.volume = bgm.volume * current.musicVolume
        if (bgm.src === playing) return
        playing = bgm.src
        music.src = bgm.src
        refused = !(yield* play(music))
      })

      const bgm = engine.view.pipe(
        Stream.map((view) => view.stage.bgm),
        Stream.changesWith((a, b) => a?.src === b?.src && a?.volume === b?.volume)
      )
      yield* Stream.zipLatest(bgm, SubscriptionRef.changes(volumes)).pipe(
        Stream.runForEach(([bgm, current]) => follow(bgm, current)),
        Effect.forkScoped
      )

      // A tap activates the page on `pointerup`, a mouse on `pointerdown`
      // (still active at its `pointerup`), a key on `keydown`.
      const inputs = Stream.merge(
        Stream.fromEventListener(document, "keydown"),
        Stream.fromEventListener(document, "pointerup")
      )
      yield* inputs.pipe(
        Stream.runForEach(() =>
          refused && playing !== null && navigator.userActivation.hasBeenActive
            ? Effect.map(play(music), (started) => { refused = !started })
            : Effect.void
        ),
        Effect.forkScoped
      )

      yield* engine.events.pipe(
        Stream.filter((event): event is Sound => event._tag === "Sound"),
        Stream.runForEach(Effect.fnUntraced(function*({ channel, src }) {
          const current = yield* SubscriptionRef.get(volumes)
          const sound = new globalThis.Audio(src)
          sound.volume = channel === "voice" ? current.voiceVolume : current.soundVolume
          // A new voice line cuts off the last one.
          if (channel === "voice") {
            voice?.pause()
            voice = sound
          }
          yield* play(sound)
        })),
        Effect.forkScoped
      )

      return Audio.of({ setVolumes: (next) => SubscriptionRef.set(volumes, next) })
    })
  )
}
