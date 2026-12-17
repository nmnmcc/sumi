/** The buttons along the textbox: back, auto, skip, the screens, the title. */
import { Mode } from "@sumi/core"
import { Schema } from "effect"
import { Feature, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Ui } from "../domain/Messages.ts"
import { Overlay } from "../domain/Saves.ts"

export const QuickMenuEvents = UiSchema.TaggedEnum({
  RolledBack: {},
  SwitchedMode: { mode: Mode },
  Opened: { overlay: Overlay },
  LeftForTitle: {}
})

export class QuickMenu extends Feature.Service<QuickMenu>()("sumi/QuickMenu", {
  props: Schema.Struct({ mode: Mode, canRollback: Schema.Boolean, ui: Ui }),
  events: QuickMenuEvents
}) {}

const QuickMenuMessage = UiSchema.TaggedEnum({
  ClickedBack: {},
  ClickedMode: { mode: Mode },
  ClickedOverlay: { overlay: Overlay },
  ClickedTitle: {}
})

const screens: ReadonlyArray<readonly [Overlay, "history" | "save" | "load" | "settings"]> = [
  ["backlog", "history"],
  ["save", "save"],
  ["load", "load"],
  ["settings", "settings"]
]

export const DefaultQuickMenu = Html.component({
  name: "DefaultQuickMenu",
  props: QuickMenu.props,
  model: Schema.Struct({}),
  message: QuickMenuMessage,
  events: QuickMenuEvents
}).make({
  init: () => ({}),
  update: {
    ClickedBack: ($) => $.emit(QuickMenuEvents.RolledBack()),
    // Pressing the mode that is on turns it off.
    ClickedMode: ($, { mode }) => $.emit(QuickMenuEvents.SwitchedMode({ mode: $.props.mode === mode ? "normal" : mode })),
    ClickedOverlay: ($, { overlay }) => $.emit(QuickMenuEvents.Opened({ overlay })),
    ClickedTitle: ($) => $.emit(QuickMenuEvents.LeftForTitle())
  },
  view: (h) => {
    const m = h.props.ui.messages
    const mode = (value: "auto" | "skip") =>
      h.button.attr("aria-pressed", `${h.props.mode === value}`).on("click", QuickMenuMessage.ClickedMode({ mode: value }))
        .children(m[value])
    return h.nav.class("sumi-quick-menu").attr("aria-label", m.quickMenu).children(
      h.button.disabled(!h.props.canRollback).on("click", QuickMenuMessage.ClickedBack()).children(m.rollback),
      mode("auto"),
      mode("skip"),
      screens.map(([overlay, label]) =>
        h.button.key(overlay).on("click", QuickMenuMessage.ClickedOverlay({ overlay })).children(m[label])
      ),
      h.button.on("click", QuickMenuMessage.ClickedTitle()).children(m.title)
    )
  }
})
