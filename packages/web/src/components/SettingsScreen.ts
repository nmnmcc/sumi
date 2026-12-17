/**
 * The player's preferences: the language, text speed, auto mode's pause,
 * volumes. The default is a native modal `<dialog>`, like the other screens.
 * Languages are offered by their names in themselves, each written in its
 * own script and direction; values are formatted for the interface's locale.
 */
import { Schema } from "effect"
import { Feature, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Language } from "../domain/Language.ts"
import { percent, plural, seconds, Ui } from "../domain/Messages.ts"
import { Preferences } from "../domain/Preferences.ts"

export const SettingsScreenEvents = UiSchema.TaggedEnum({
  Changed: { preferences: Preferences },
  Closed: {}
})

export class SettingsScreen extends Feature.Service<SettingsScreen>()("sumi/SettingsScreen", {
  props: Schema.Struct({
    preferences: Preferences,
    /** Whether the last change could not be kept, while it is news. */
    status: Schema.NullOr(Schema.String),
    /** The languages the game can be read in. */
    languages: Schema.Array(Language),
    ui: Ui
  }),
  events: SettingsScreenEvents
}) {}

/** The text speeds the slider offers, slowest first; the last shows lines at once. */
const speeds = [10, 20, 30, 40, 60, 80, 120, Infinity]

/** The slider position closest to `speed`. */
const nearestSpeed = (speed: number): number => {
  const exact = speeds.indexOf(speed)
  if (exact !== -1) return exact
  return speeds.reduce((best, s, i) => Math.abs(s - speed) < Math.abs(speeds[best]! - speed) ? i : best, 0)
}

const Field = Schema.Literals(["textSpeed", "autoDelayMs", "musicVolume", "soundVolume", "voiceVolume"])
type Field = typeof Field.Type

const SettingsScreenMessage = UiSchema.TaggedEnum({
  /** A slider's position: an index into `speeds`, seconds, or percent. */
  Slid: { field: Field, value: Schema.Number },
  /** A language's locale; `""` for the browser's. */
  ChoseLanguage: { locale: Schema.String },
  ClickedClose: {},
  /** Escape, or another close request. */
  CancelledDialog: {}
})

export const DefaultSettingsScreen = Html.component({
  name: "DefaultSettingsScreen",
  props: SettingsScreen.props,
  model: Schema.Struct({}),
  message: SettingsScreenMessage,
  events: SettingsScreenEvents
}).make({
  init: () => ({}),
  update: {
    Slid: ($, { field, value }) => {
      const next = field === "textSpeed"
        ? speeds[value]!
        : field === "autoDelayMs"
        ? value * 1000
        : value / 100
      return $.emit(SettingsScreenEvents.Changed({ preferences: { ...$.props.preferences, [field]: next } }))
    },
    ChoseLanguage: ($, { locale }) =>
      $.emit(SettingsScreenEvents.Changed({ preferences: { ...$.props.preferences, language: locale === "" ? null : locale } })),
    ClickedClose: ($) => $.emit(SettingsScreenEvents.Closed()),
    CancelledDialog: ($) => $.emit(SettingsScreenEvents.Closed())
  },
  view: (h) => {
    const { preferences: p, languages, status, ui } = h.props
    const m = ui.messages
    const slider = (
      field: Field,
      label: string,
      range: { readonly min: number; readonly max: number; readonly step: number },
      value: number,
      shown: string
    ) =>
      h.div.class("sumi-setting").children(
        h.label(
          h.span(label),
          h.input.attrs({ type: "range", min: `${range.min}`, max: `${range.max}`, step: `${range.step}` })
            .attr("aria-valuetext", shown).value(`${value}`)
            .on("input", ({ value }) => SettingsScreenMessage.Slid({ field, value: Number(value) }))
        ),
        h.output.attr("aria-hidden", "true").children(shown)
      )
    const speed = nearestSpeed(p.textSpeed)
    const perSecond = speeds[speed]!
    const volume = (field: "musicVolume" | "soundVolume" | "voiceVolume") =>
      slider(field, m[field], { min: 0, max: 100, step: 5 }, Math.round(p[field] * 100), percent(ui, p[field]))
    return h.dialog.modal(true).class("sumi-screen", "sumi-settings").attr("aria-label", m.settings)
      .on("cancel", SettingsScreenMessage.CancelledDialog())
      .children(
        h.header(h.h2(m.settings), h.button.class("sumi-close").on("click", SettingsScreenMessage.ClickedClose()).children(m.close)),
        h.div.class("sumi-setting").children(
          h.label(
            h.span(m.language),
            // Named outright: a select inside its label would take the options' text into its name.
            h.select.attr("aria-label", m.language).value(p.language ?? "")
              .on("change", ({ value }) => SettingsScreenMessage.ChoseLanguage({ locale: value }))
              .children(
                h.option.attr("value", "").children(m.browserLanguage),
                languages.map((language) =>
                  h.option.key(language.locale).attrs({ value: language.locale, lang: language.locale, dir: language.dir })
                    .children(language.name)
                )
              )
          )
        ),
        slider("textSpeed", m.textSpeed, { min: 0, max: speeds.length - 1, step: 1 }, speed,
          perSecond === Infinity ? m.instant : plural(ui, m.charactersPerSecond, perSecond)),
        slider("autoDelayMs", m.autoDelay, { min: 0, max: 5, step: 0.5 }, p.autoDelayMs / 1000, seconds(ui, p.autoDelayMs / 1000)),
        volume("musicVolume"),
        volume("soundVolume"),
        volume("voiceVolume"),
        h.p.class("sumi-status").attr("role", "status").children(status ?? "")
      )
  }
})
