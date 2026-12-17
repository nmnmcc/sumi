/** The player's preferences, followed as they change. */
import { Effect } from "effect"
import { Query } from "effect/ui"
import { Preferences } from "../../domain/Preferences.ts"
import { PreferencesStore } from "../services/PreferencesStore.ts"

export class CurrentPreferences extends Query.StreamService<CurrentPreferences>()("sumi/CurrentPreferences", {
  success: Preferences
}) {
  static readonly layer = this.toLayer(Effect.map(Effect.service(PreferencesStore), (store) => () => store.changes))
}
