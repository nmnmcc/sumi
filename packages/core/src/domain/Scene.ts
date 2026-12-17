/**
 * What is on screen: the stage (pictures, sprites, music, transition), the
 * textbox and the backlog, and the pure changes stage directions are made of.
 * Part of every view model and every checkpoint.
 */
import { Array as Arr, Schema } from "effect"
import * as Text from "./Text.ts"

export const TransitionKind = Schema.Literals(["none", "fade", "dissolve"])
export type TransitionKind = typeof TransitionKind.Type

/** `key` changes whenever a new transition starts, so renderers can restart CSS animations. */
export const Transition = Schema.Struct({
  kind: TransitionKind,
  durationMs: Schema.Number,
  key: Schema.Int
})
export type Transition = typeof Transition.Type

export const Picture = Schema.Struct({ src: Schema.String })
export type Picture = typeof Picture.Type

/** `src: null` means the art has not been delivered yet: renderers draw a labelled placeholder. */
export const Sprite = Schema.Struct({
  id: Schema.String,
  /** The character's name: the picture's text alternative. */
  name: Text.Text,
  expr: Schema.NullOr(Schema.String),
  src: Schema.NullOr(Schema.String),
  at: Schema.Number,
  z: Schema.Int
})
export type Sprite = typeof Sprite.Type

export const Music = Schema.Struct({ src: Schema.String, volume: Schema.Number })
export type Music = typeof Music.Type

export const Stage = Schema.Struct({
  bg: Schema.NullOr(Picture),
  cg: Schema.NullOr(Picture),
  sprites: Schema.Array(Sprite),
  bgm: Schema.NullOr(Music),
  transition: Transition
})
export type Stage = typeof Stage.Type

/** Who says a line; the name is text, translated like the line itself. */
export const Speaker = Schema.Struct({ name: Text.Text, color: Schema.NullOr(Schema.String) })
export type Speaker = typeof Speaker.Type

export const Variant = Schema.Literals(["say", "narrate", "quote"])
export type Variant = typeof Variant.Type

/** A line as the story said it, in no language yet: the textbox and every backlog entry. */
export const Line = Schema.Struct({
  speaker: Schema.NullOr(Speaker),
  text: Text.Text,
  variant: Variant
})
export type Line = typeof Line.Type

/** Everything the story has put on screen; part of every checkpoint. */
export const Scene = Schema.Struct({
  stage: Stage,
  textbox: Schema.NullOr(Line),
  backlog: Schema.Array(Line)
})
export type Scene = typeof Scene.Type

// -- positions ----------------------------------------------------------------

/** Named places on the stage, as fractions of its width from the left; the stage is a picture, so not mirrored for right-to-left text. */
export const positions = { left: 0.25, center: 0.5, right: 0.75 } as const
export type Position = keyof typeof positions | number

export const positionOf = (position: Position): number =>
  typeof position === "number" ? position : positions[position]

// -- changes ------------------------------------------------------------------

export const empty: Scene = {
  stage: {
    bg: null,
    cg: null,
    sprites: [],
    bgm: null,
    transition: { kind: "none", durationMs: 0, key: 0 }
  },
  textbox: null,
  backlog: []
}

export const transition = (kind: TransitionKind, durationMs: number) => (scene: Scene): Scene => ({
  ...scene,
  stage: { ...scene.stage, transition: { kind, durationMs, key: scene.stage.transition.key + 1 } }
})

/** `scene` with the source of every picture, sprite and music passed through `f`. */
export const mapSources = (f: (src: string) => string) => (scene: Scene): Scene => {
  const { bg, cg, sprites, bgm } = scene.stage
  return {
    ...scene,
    stage: {
      ...scene.stage,
      bg: bg === null ? null : { ...bg, src: f(bg.src) },
      cg: cg === null ? null : { ...cg, src: f(cg.src) },
      sprites: sprites.map((sprite) => sprite.src === null ? sprite : { ...sprite, src: f(sprite.src) }),
      bgm: bgm === null ? null : { ...bgm, src: f(bgm.src) }
    }
  }
}

export const background = (picture: Picture | null) => (scene: Scene): Scene => ({
  ...scene,
  stage: { ...scene.stage, bg: picture }
})

export const cg = (picture: Picture | null) => (scene: Scene): Scene => ({
  ...scene,
  stage: { ...scene.stage, cg: picture }
})

export const music = (bgm: Music | null) => (scene: Scene): Scene => ({
  ...scene,
  stage: { ...scene.stage, bgm }
})

/**
 * Shows a sprite, or updates it in place when already shown. `at: null` keeps
 * the current position (centre for a new sprite); depth is kept on update.
 */
export const show = (sprite: Omit<Sprite, "z" | "at">, at: number | null) => (scene: Scene): Scene => {
  const sprites = scene.stage.sprites
  const current = sprites.find((s) => s.id === sprite.id)
  const placed = { ...sprite, at: at ?? current?.at ?? positions.center }
  return {
    ...scene,
    stage: {
      ...scene.stage,
      sprites: current === undefined
        ? [...sprites, { ...placed, z: Math.max(0, ...sprites.map((s) => s.z + 1)) }]
        : sprites.map((s) => s.id === sprite.id ? { ...placed, z: s.z } : s)
    }
  }
}

export const hide = (id: string) => (scene: Scene): Scene => ({
  ...scene,
  stage: { ...scene.stage, sprites: scene.stage.sprites.filter((s) => s.id !== id) }
})

/** Changes the expression of a sprite if it is on stage. */
export const express = (id: string, expr: string, src: string | null) => (scene: Scene): Scene => ({
  ...scene,
  stage: {
    ...scene.stage,
    sprites: scene.stage.sprites.map((s) => s.id === id ? { ...s, expr, src } : s)
  }
})

/** Puts a line in the textbox and appends it to the backlog (bounded). */
export const say = (line: Line, backlogSize: number) => (scene: Scene): Scene => ({
  ...scene,
  textbox: line,
  backlog: Arr.takeRight([...scene.backlog, line], backlogSize)
})

export const clearText = (scene: Scene): Scene => ({ ...scene, textbox: null })
