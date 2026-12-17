/**
 * The textbox: who speaks and the line, as far as the typewriter has got.
 * The engine runs the typewriter (`revealed`, always between graphemes); the
 * default implementation keeps the rest of the line in place, invisible, so
 * the text doesn't reflow, and gives screen readers the whole line once. The
 * line is in the story's language (`lang`, `dir`), which need not be the
 * interface's.
 */
import * as Core from "@sumi/core"
import { Schema } from "effect"
import { Feature } from "effect/ui"
import { Html } from "effect/ui/html"
import { direction } from "../domain/Locale.ts"
import { Ui } from "../domain/Messages.ts"

export class Textbox extends Feature.Service<Textbox>()("sumi/Textbox", {
  props: Schema.Struct({
    textbox: Schema.NullOr(Core.Textbox),
    /** The story's language. */
    locale: Schema.String,
    ui: Ui
  })
}) {}

export const DefaultTextbox = Html.component({
  name: "DefaultTextbox",
  props: Textbox.props,
  model: Schema.Struct({}),
  message: Schema.Never
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) => {
    const { textbox: box, locale, ui } = h.props
    const section = h.section.attr("aria-label", ui.messages.dialogue)
    if (box === null) return section.class("sumi-textbox", "sumi-empty")
    const said = { lang: locale, dir: direction(locale) }
    const shown = box.text.slice(0, box.revealed)
    return section.class("sumi-textbox", `sumi-${box.variant}`).children(
      box.speaker !== null &&
        h.p.class("sumi-speaker").attrs(said).style({ color: box.speaker.color ?? undefined }).children(box.speaker.name),
      h.p.class("sumi-line").attrs(said).attr("aria-hidden", "true").children(
        h.span.class("sumi-revealed").children(shown),
        h.span.class("sumi-unrevealed").children(box.text.slice(shown.length))
      ),
      h.p.key(box.lineId).class("sumi-visually-hidden").attrs(said).attr("aria-live", "polite").children(box.text)
    )
  }
})
