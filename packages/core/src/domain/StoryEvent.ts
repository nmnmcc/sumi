/** What happened in the story, for hosts to react to (sound, analytics, tests). */
import { Schema } from "effect"

export const StoryEvent = Schema.TaggedUnion({
  LabelEntered: { target: Schema.String },
  LineShown: { lineId: Schema.String, speaker: Schema.NullOr(Schema.String), text: Schema.String },
  ChoiceMade: { index: Schema.Int, text: Schema.String },
  Sound: { channel: Schema.Literals(["sfx", "voice"]), src: Schema.String },
  /** Replay stopped following the log at `step`: the story changed since it was recorded. */
  Diverged: { step: Schema.Int },
  Ended: {},
  Failed: { message: Schema.String }
})
export type StoryEvent = typeof StoryEvent.Type
