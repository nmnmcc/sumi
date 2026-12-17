/** The interface's language and the story's languages, followed as they change. */
import { Effect } from "effect"
import { Query } from "effect/ui"
import { Localized } from "../domain/Messages.ts"
import { Localization } from "./Localization.ts"

export class CurrentLocalization extends Query.StreamService<CurrentLocalization>()("sumi/CurrentLocalization", {
  success: Localized
}) {
  static readonly layer = this.toLayer(Effect.map(Effect.service(Localization), (localization) => () => localization.changes))
}
