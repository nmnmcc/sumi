/** The menu of a choice point. A disabled choice is shown and can't be taken. */
import * as Core from "@sumi/core"
import { Schema } from "effect"
import { Feature, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { direction } from "../domain/Locale.ts"
import { Ui } from "../domain/Messages.ts"

export const ChoicesEvents = UiSchema.TaggedEnum({
  Chose: { index: Schema.Int }
})

export class Choices extends Feature.Service<Choices>()("sumi/Choices", {
  props: Schema.Struct({
    menu: Core.Menu,
    /** The story's language, which the choices are in. */
    locale: Schema.String,
    ui: Ui
  }),
  events: ChoicesEvents
}) {}

const ChoicesMessage = UiSchema.TaggedEnum({
  ClickedChoice: { index: Schema.Int }
})

export const DefaultChoices = Html.component({
  name: "DefaultChoices",
  props: Choices.props,
  model: Schema.Struct({}),
  message: ChoicesMessage,
  events: ChoicesEvents
}).make({
  init: () => ({}),
  update: {
    ClickedChoice: ($, { index }) => $.emit(ChoicesEvents.Chose({ index }))
  },
  view: (h) => {
    const { menu, locale, ui } = h.props
    return h.nav.class("sumi-choices").attr("aria-label", ui.messages.choices).children(
      menu.choices.map((choice, index) =>
        h.button.key(`${index}`).class("sumi-choice").attrs({ lang: locale, dir: direction(locale) })
          .disabled(!choice.enabled)
          .on("click", ChoicesMessage.ClickedChoice({ index }))
          .children(choice.text)
      )
    )
  }
})
