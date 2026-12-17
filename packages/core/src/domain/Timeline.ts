/**
 * The replay timeline: checkpoints plus the log of player inputs. Steps are
 * absolute: step `n` is the n-th wait for input since the game started, and
 * `inputs[n - base]` is what the player did there.
 */
import { Array as Arr, Option, Schema } from "effect"
import { Checkpoint, Input, type SaveData } from "./Save.ts"

export const Timeline = Schema.Struct({
  /** Ordered by `step`; several checkpoints may share a step. */
  checkpoints: Schema.Array(Checkpoint),
  base: Schema.Int,
  inputs: Schema.Array(Input)
})
export type Timeline = typeof Timeline.Type

export const empty: Timeline = { checkpoints: [], base: 0, inputs: [] }

export const start = (checkpoint: Checkpoint): Timeline => ({
  checkpoints: [checkpoint],
  base: checkpoint.step,
  inputs: []
})

export const fromSave = (save: SaveData): Timeline => ({
  checkpoints: [save.checkpoint],
  base: save.checkpoint.step,
  inputs: save.inputs
})

/** The step the story is at: the first one without a logged input. */
export const end = (self: Timeline): number => self.base + self.inputs.length

export const inputAt = (self: Timeline, step: number): Option.Option<Input> =>
  step < self.base ? Option.none() : Arr.get(self.inputs, step - self.base)

/** Logs `input` at `step`, forgetting anything logged after it. */
export const record = (step: number, input: Input) => (self: Timeline): Timeline => ({
  ...self,
  inputs: [...self.inputs.slice(0, step - self.base), input]
})

export const truncate = (step: number) => (self: Timeline): Timeline => ({
  ...self,
  inputs: self.inputs.slice(0, Math.max(0, step - self.base))
})

/** Appends a checkpoint, dropping the oldest (and the inputs before it) beyond `max`. */
export const checkpoint = (cp: Checkpoint, max: number) => (self: Timeline): Timeline => {
  const checkpoints = Arr.takeRight([...self.checkpoints, cp], Math.max(1, max))
  const base = checkpoints[0]!.step
  return { checkpoints, base, inputs: self.inputs.slice(base - self.base) }
}

export const oldest = (self: Timeline): number => self.checkpoints[0]?.step ?? end(self)

export const canRollback = (self: Timeline): boolean => oldest(self) < end(self)

/**
 * Prepares a replay that stops at `step`: picks the latest checkpoint at or
 * before it that `usable` accepts, drops the checkpoints after it (the replay
 * records them again) and the inputs from `step` on.
 */
export const rewind = (step: number, usable: (cp: Checkpoint) => boolean) =>
(self: Timeline): Option.Option<readonly [Checkpoint, Timeline]> =>
  Option.map(
    Arr.findLastIndex(self.checkpoints, (cp) => cp.step <= step && usable(cp)),
    (index) =>
      [self.checkpoints[index]!, {
        ...truncate(step)(self),
        checkpoints: self.checkpoints.slice(0, index + 1)
      }] as const
  )

/** The newest checkpoint and the inputs needed to come back to the current step. */
export const toSave = (self: Timeline): Option.Option<Pick<SaveData, "checkpoint" | "inputs">> =>
  Option.map(Arr.last(self.checkpoints), (cp) => ({
    checkpoint: cp,
    inputs: self.inputs.slice(cp.step - self.base)
  }))
