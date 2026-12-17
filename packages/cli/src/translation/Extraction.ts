/**
 * What `sumi i18n extract` writes (SPEC.md 10): every text of the game in
 * the order a translator meets it, with the translations made so far.
 * Pure: the command reads and writes the files.
 */
import { readingOrder, type StoryManifest } from "@sumi/compiler"
import { castName, gameTitle, speakerName, type Translation } from "@sumi/core"

/** A text to translate: its id and its template as the game has it now. */
export interface Source {
  readonly id: string
  readonly template: string
}

/** What of the game is outside its stories: its title, its cast and where it starts. */
export interface GameTexts {
  readonly title: string
  readonly cast: Readonly<Record<string, { readonly name: string }>>
  readonly start: string
}

/**
 * Every text of the game: the title, the cast's names, then the stories'
 * texts in reading order, each anonymous speaker before its first line.
 */
export const sources = (game: GameTexts, manifests: ReadonlyArray<StoryManifest>): ReadonlyArray<Source> => {
  const found = new Map<string, string>()
  const add = ({ id, template }: { readonly id: string; readonly template: string }) => {
    if (!found.has(id)) found.set(id, template)
  }
  add(gameTitle(game.title))
  for (const [key, character] of Object.entries(game.cast)) add(castName(key, character.name))
  for (const manifest of readingOrder(game.start, manifests)) {
    for (const line of manifest.lines) {
      if (line.speaker !== null && !line.speaker.cast) add(speakerName(line.speaker.name))
      add({ id: line.id, template: line.text })
    }
  }
  return [...found].map(([id, template]) => ({ id, template }))
}

export interface Extraction {
  /** The translation to write: every current text, translated or not, in reading order. */
  readonly translation: Translation
  /** Texts not in the translation before. */
  readonly added: ReadonlyArray<string>
  /**
   * Translated texts whose source has changed since: shown as written until
   * a translator checks them and sets `source` to `now`.
   */
  readonly changed: ReadonlyArray<{ readonly id: string; readonly was: string; readonly now: string }>
  /** Texts the game no longer has, left out, with what they were. */
  readonly removed: ReadonlyArray<{ readonly id: string; readonly entry: Translation[string] }>
}

/** `existing` brought up to date with `texts`, keeping every translation made. */
export const extract = (texts: ReadonlyArray<Source>, existing: Translation): Extraction => {
  const translation: Record<string, Translation[string]> = {}
  const added: Array<string> = []
  const changed: Array<Extraction["changed"][number]> = []
  for (const { id, template } of texts) {
    const entry = existing[id]
    if (entry === undefined) {
      added.push(id)
      translation[id] = { source: template, text: null }
    } else if (entry.text === null) {
      translation[id] = { source: template, text: null }
    } else {
      // The source stays what was translated: the runtime falls back to the
      // current text until a translator updates it.
      if (entry.source !== template) changed.push({ id, was: entry.source, now: template })
      translation[id] = entry
    }
  }
  const current = new Set(texts.map((text) => text.id))
  const removed = Object.entries(existing).filter(([id]) => !current.has(id)).map(([id, entry]) => ({ id, entry }))
  return { translation, added, changed, removed }
}
