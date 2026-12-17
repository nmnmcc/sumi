/** The engine's view model, followed as it changes. */
import { Engine, ViewModel } from "@sumi/core"
import { Effect } from "effect"
import { Query } from "effect/ui"

export class EngineView extends Query.StreamService<EngineView>()("sumi/EngineView", { success: ViewModel }) {
  static readonly layer = this.toLayer(Effect.map(Effect.service(Engine), (engine) => () => engine.view))
}
