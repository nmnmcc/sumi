/** The title screen, shown before a game starts and after leaving one. */
import { Schema } from "effect"
import { Feature, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { direction } from "../domain/Locale.ts"
import { Ui } from "../domain/Messages.ts"

export const TitleScreenEvents = UiSchema.TaggedEnum({
  Started: {},
  Opened: { overlay: Schema.Literals(["load", "settings"]) }
})

export class TitleScreen extends Feature.Service<TitleScreen>()("sumi/TitleScreen", {
  props: Schema.Struct({
    /** The game's title, in the story's language. */
    title: Schema.String,
    locale: Schema.String,
    ui: Ui
  }),
  events: TitleScreenEvents
}) {}

const TitleScreenMessage = UiSchema.TaggedEnum({
  ClickedStart: {},
  ClickedLoad: {},
  ClickedSettings: {}
})

export const DefaultTitleScreen = Html.component({
  name: "DefaultTitleScreen",
  props: TitleScreen.props,
  model: Schema.Struct({}),
  message: TitleScreenMessage,
  events: TitleScreenEvents
}).make({
  init: () => ({}),
  update: {
    ClickedStart: ($) => $.emit(TitleScreenEvents.Started()),
    ClickedLoad: ($) => $.emit(TitleScreenEvents.Opened({ overlay: "load" })),
    ClickedSettings: ($) => $.emit(TitleScreenEvents.Opened({ overlay: "settings" }))
  },
  view: (h) => {
    const { title, locale, ui: { messages: m } } = h.props
    return h.section.class("sumi-title").children(
      h.h1.attrs({ lang: locale, dir: direction(locale) }).children(title),
      h.nav.attr("aria-label", m.titleMenu).children(
        h.button.on("click", TitleScreenMessage.ClickedStart()).children(m.start),
        h.button.on("click", TitleScreenMessage.ClickedLoad()).children(m.load),
        h.button.on("click", TitleScreenMessage.ClickedSettings()).children(m.settings)
      )
    )
  }
})
