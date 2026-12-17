/**
 * The lines shown so far. The default is a native modal `<dialog>` listing
 * them oldest first, in reading order, opened scrolled to the newest.
 */
import * as Core from "@sumi/core"
import { Effect, Schema } from "effect"
import { Component, Feature, Mount, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { direction } from "../domain/Locale.ts"
import { Ui } from "../domain/Messages.ts"

export const BacklogScreenEvents = UiSchema.TaggedEnum({
  Closed: {}
})

export class BacklogScreen extends Feature.Service<BacklogScreen>()("sumi/BacklogScreen", {
  props: Schema.Struct({
    backlog: Schema.Array(Core.Line),
    /** The story's language, which the lines are in. */
    locale: Schema.String,
    ui: Ui
  }),
  events: BacklogScreenEvents
}) {}

const BacklogScreenMessage = UiSchema.TaggedEnum({
  ClickedClose: {},
  /** Escape, or another close request. */
  CancelledDialog: {}
})

/** Scrolls an element to its end once it is on the page. */
export const ScrollToEnd = Mount.make(
  "sumi/ScrollToEnd",
  {},
  (node: HTMLElement) => Effect.sync(() => node.scrollTo({ top: node.scrollHeight })).pipe(Effect.as(Component.noop))
)

export const DefaultBacklogScreen = Html.component({
  name: "DefaultBacklogScreen",
  props: BacklogScreen.props,
  model: Schema.Struct({}),
  message: BacklogScreenMessage,
  events: BacklogScreenEvents
}).make({
  init: () => ({}),
  update: {
    ClickedClose: ($) => $.emit(BacklogScreenEvents.Closed()),
    CancelledDialog: ($) => $.emit(BacklogScreenEvents.Closed())
  },
  view: (h) => {
    const { backlog, locale, ui: { messages: m } } = h.props
    return h.dialog.modal(true).class("sumi-screen", "sumi-backlog").attr("aria-label", m.history)
      .on("cancel", BacklogScreenMessage.CancelledDialog())
      .children(
        h.header(h.h2(m.history), h.button.class("sumi-close").on("click", BacklogScreenMessage.ClickedClose()).children(m.close)),
        h.ol.class("sumi-backlog-entries").attrs({ lang: locale, dir: direction(locale) }).onMount(ScrollToEnd({})).children(
          backlog.map((entry, index) =>
            // A line said twice is two entries: the key is its place.
            h.li.key(`${index}`).class(`sumi-${entry.variant}`).children(
              entry.speaker !== null &&
                h.span.class("sumi-speaker").style({ color: entry.speaker.color ?? undefined }).children(entry.speaker.name),
              h.span.class("sumi-line").children(entry.text)
            )
          )
        )
      )
  }
})
