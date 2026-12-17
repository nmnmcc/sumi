/**
 * The stage: background, sprites and CG, with the transition the story asked
 * for. `DefaultStage` keeps the pictures a transition replaces on screen
 * until the transition's CSS animations finish (the browser says when, with
 * the Web Animations API): under the new one for `dissolve`, until the
 * screen is dark for `fade`.
 */
import * as Core from "@sumi/core"
import { Schema } from "effect"
import { Feature, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import { direction } from "../domain/Locale.ts"

export class Stage extends Feature.Service<Stage>()("sumi/Stage", {
  props: Schema.Struct({
    stage: Core.Stage,
    /** The story's language, which the characters' names (the pictures' text alternatives) are in. */
    locale: Schema.String
  })
}) {}

const Layer = Schema.Literals(["bg", "cg"])
type Layer = typeof Layer.Type
const layers: ReadonlyArray<Layer> = ["bg", "cg"]

/** A picture a transition is taking off the stage. */
const Leaving = Schema.Struct({
  key: Schema.String,
  /** The key of the transition taking it off. */
  transition: Schema.Int,
  layer: Layer,
  picture: Core.Picture,
  kind: Core.TransitionKind,
  durationMs: Schema.Number,
  /** Whether a new picture comes in its place. */
  replaced: Schema.Boolean
})
type Leaving = typeof Leaving.Type

const StageMessage = UiSchema.TaggedEnum({
  StartedTransition: { transition: Schema.Int, leaving: Schema.Array(Leaving) },
  SettledTransition: { transition: Schema.Int }
})

const StageElement = Html.ref("Stage", "div")

/** The pictures `next` takes off the stage, if it starts a transition. */
export const leavingOf = (next: Core.Stage, previous: Core.Stage): ReadonlyArray<Leaving> => {
  const { durationMs, key, kind } = next.transition
  if (key === previous.transition.key || kind === "none" || durationMs <= 0) return []
  return layers.flatMap((layer) => {
    const was = previous[layer]
    const now = next[layer]
    return was === null || was.src === now?.src
      ? []
      : [{
        key: `${layer}:${previous.transition.key}`,
        transition: key,
        layer,
        picture: was,
        kind,
        durationMs,
        replaced: now !== null
      }]
  })
}

const duration = (ms: number) => ({ "--sumi-duration": `${ms}ms` })

export const DefaultStage = Html.component({
  name: "DefaultStage",
  props: Stage.props,
  model: Schema.Struct({ leaving: Schema.Array(Leaving) }),
  message: StageMessage
}).make({
  init: () => ({ leaving: [] }),
  onPropsChange: (props, previous) => {
    const leaving = leavingOf(props.stage, previous.stage)
    return leaving.length === 0
      ? undefined
      : StageMessage.StartedTransition({ transition: props.stage.transition.key, leaving })
  },
  update: {
    // Once every animation on the stage has finished, the pictures this
    // transition (and any before it) took off can go.
    StartedTransition: ($, { transition, leaving }) =>
      $.evolve({ leaving: (current) => [...current, ...leaving] }).run(
        HtmlCommand.waitForAnimations(StageElement, () => StageMessage.SettledTransition({ transition }))
      ),
    SettledTransition: ($, { transition }) =>
      $.evolve({ leaving: (current) => current.filter((l) => l.transition > transition) })
  },
  view: (h, model) => {
    const { stage } = h.props
    const { kind, durationMs } = stage.transition
    const picture = (layer: Layer) => {
      const shown = stage[layer]
      return [
        ...model.leaving.filter((l) => l.layer === layer).map((l) =>
          h.img.key(l.key).class("sumi-picture", `sumi-${layer}`, "sumi-leaving", `sumi-${l.kind}`, l.replaced && "sumi-replaced")
            .style(duration(l.durationMs)).attrs({ src: l.picture.src, alt: "" })
        ),
        shown !== null &&
        h.img.key(`${layer}:${stage.transition.key}`).class("sumi-picture", `sumi-${layer}`, "sumi-entering", `sumi-${kind}`)
          .style(duration(durationMs)).attrs({ src: shown.src, alt: "" })
      ]
    }
    return h.div.ref(StageElement).class("sumi-stage").children(
      ...picture("bg"),
      h.div.class("sumi-sprites").children(
        stage.sprites.map((sprite) => {
          const named = { lang: h.props.locale, dir: direction(h.props.locale) }
          const place = h.div.key(sprite.id).class("sumi-sprite").style({ left: `${sprite.at * 100}%`, zIndex: `${sprite.z}` })
          return sprite.src === null
            // Art not delivered yet: a labelled placeholder.
            ? place.class("sumi-sprite-missing").attrs(named).children(
              h.span.class("sumi-sprite-name").children(sprite.name),
              sprite.expr !== null && h.span.class("sumi-sprite-expr").children(sprite.expr)
            )
            : place.children(h.img.attrs({ ...named, src: sprite.src, alt: sprite.name }))
        })
      ),
      ...picture("cg"),
      kind === "fade" && durationMs > 0 && h.div.key(`curtain:${stage.transition.key}`).class("sumi-curtain").style(duration(durationMs))
    )
  }
})
