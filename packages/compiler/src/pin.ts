/** Markdown story → the edits that pin its line ids (see `emit/pins.ts`). Pure. */
import type { TextEdit } from "./domain/TextEdit.ts"
import { pins } from "./emit/pins.ts"
import { parse } from "./parse/document.ts"

export const pinLineIds = (source: string, fileKey: string): ReadonlyArray<TextEdit> =>
  pins(parse(source, fileKey).story, source)
