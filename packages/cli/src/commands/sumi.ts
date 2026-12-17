/** `sumi`: every command (SPEC.md 10). */
import { Command } from "effect/cli"
import { check } from "./check.ts"
import { explore } from "./explore.ts"
import { i18n } from "./i18n.ts"
import { ids } from "./ids.ts"
import { play } from "./play.ts"

export const sumi = Command.make("sumi").pipe(
  Command.withDescription("Check, explore, translate and play a Sumi game"),
  Command.withSubcommands([check, explore, i18n, ids, play])
)
