/**
 * The saves screen, for saving or loading: one button per slot, the export /
 * import of every save as a file (SPEC.md 8.2), and what came of the last of
 * these. The default is a native modal `<dialog>`: the browser keeps focus in
 * it, makes the game under it inert, and turns Escape into `cancel`.
 */
import { Schema } from "effect"
import { Feature, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { direction } from "../domain/Locale.ts"
import { format, time, Ui } from "../domain/Messages.ts"
import { slotNumber } from "../domain/Notice.ts"
import { Slot } from "../domain/Saves.ts"

export const SavesScreenEvents = UiSchema.TaggedEnum({
  Picked: { slot: Schema.String },
  Exported: {},
  Imported: { file: Schema.instanceOf(File) },
  Closed: {}
})

export class SavesScreen extends Feature.Service<SavesScreen>()("sumi/SavesScreen", {
  props: Schema.Struct({
    action: Schema.Literals(["save", "load"]),
    slots: Schema.Array(Slot),
    /** What came of the last save, load, export or import, while it is news. */
    status: Schema.NullOr(Schema.String),
    /** The story's language, which the previews are in. */
    locale: Schema.String,
    ui: Ui
  }),
  events: SavesScreenEvents
}) {}

const SavesScreenMessage = UiSchema.TaggedEnum({
  ClickedSlot: { slot: Schema.String },
  ClickedExport: {},
  ChoseFiles: { files: Schema.Array(Schema.instanceOf(File)) },
  ClickedClose: {},
  /** Escape, or another close request. */
  CancelledDialog: {}
})

export const DefaultSavesScreen = Html.component({
  name: "DefaultSavesScreen",
  props: SavesScreen.props,
  model: Schema.Struct({}),
  message: SavesScreenMessage,
  events: SavesScreenEvents
}).make({
  init: () => ({}),
  update: {
    ClickedSlot: ($, { slot }) => $.emit(SavesScreenEvents.Picked({ slot })),
    ClickedExport: ($) => $.emit(SavesScreenEvents.Exported()),
    ChoseFiles: ($, { files: [file] }) => file === undefined ? $.model : $.emit(SavesScreenEvents.Imported({ file })),
    ClickedClose: ($) => $.emit(SavesScreenEvents.Closed()),
    CancelledDialog: ($) => $.emit(SavesScreenEvents.Closed())
  },
  view: (h) => {
    const { action, slots, status, locale, ui } = h.props
    const m = ui.messages
    const title = action === "save" ? m.save : m.load
    return h.dialog.modal(true).class("sumi-screen", "sumi-saves").attr("aria-label", title)
      .on("cancel", SavesScreenMessage.CancelledDialog())
      .children(
        h.header(h.h2(title), h.button.class("sumi-close").on("click", SavesScreenMessage.ClickedClose()).children(m.close)),
        h.ol.class("sumi-slots").children(
          slots.map(({ slot, savedAt, preview }) => {
            const number = slotNumber(slot)
            const when = savedAt === null ? null : time(ui, savedAt)
            return h.li.key(slot).children(
              h.button.class("sumi-slot").disabled(action === "load" && savedAt === null)
                .attr("aria-label", format(ui, when === null ? m.slotEmpty : m.slotSaved, { slot: number, time: when ?? "" }))
                .on("click", SavesScreenMessage.ClickedSlot({ slot }))
                .children(
                  h.span.class("sumi-slot-number").children(format(ui, m.slot, { slot: number })),
                  savedAt === null
                    ? h.span.class("sumi-slot-empty").children(m.emptySlot)
                    : [
                      h.time.class("sumi-slot-time").attr("datetime", new Date(savedAt).toISOString()).children(when),
                      h.span.class("sumi-slot-preview").attrs({ lang: locale, dir: direction(locale) }).children(preview ?? "")
                    ]
                )
            )
          })
        ),
        h.footer(
          h.p.class("sumi-status").attr("role", "status").children(status ?? ""),
          h.button.on("click", SavesScreenMessage.ClickedExport()).children(m.exportSaves),
          h.label.class("sumi-file-button").children(
            m.importSaves,
            h.input.attrs({ type: "file", accept: ".json,application/json" }).class("sumi-visually-hidden").value("")
              .on("change", ({ files }) => SavesScreenMessage.ChoseFiles({ files }))
          )
        )
      )
  }
})
