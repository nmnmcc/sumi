/**
 * How a command fails, each with what the user is told: `Command.run` prints
 * `CliError.userMessage`, and the process exits with status 1.
 */
import { Schema } from "effect"
import { CliError } from "effect/cli"

/** The project could not be read, or its code could not be loaded; `message` says why. */
export class ProjectUnusable extends Schema.TaggedError<ProjectUnusable>()("ProjectUnusable", {
  message: Schema.String
}) {
  override get [CliError.userMessage](): string {
    return this.message
  }
}

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`

/** `sumi check` found errors, printed before. */
export class ChecksFailed extends Schema.TaggedError<ChecksFailed>()("ChecksFailed", {
  errors: Schema.Int,
  warnings: Schema.Int
}) {
  override get [CliError.userMessage](): string {
    return `Found ${count(this.errors, "error")}${this.warnings === 0 ? "" : ` and ${count(this.warnings, "warning")}`}.`
  }
}

/** `sumi explore` found paths that fail, printed before. */
export class ExplorationFailed extends Schema.TaggedError<ExplorationFailed>()("ExplorationFailed", {
  failures: Schema.Int
}) {
  override get [CliError.userMessage](): string {
    return `${count(this.failures, "path")} failed.`
  }
}

/** A locale that is not a BCP 47 language tag, or the one the game is written in. */
export class LocaleUnusable extends Schema.TaggedError<LocaleUnusable>()("LocaleUnusable", {
  locale: Schema.String,
  reason: Schema.Literals(["invalid", "source"])
}) {
  override get [CliError.userMessage](): string {
    return this.reason === "invalid"
      ? `"${this.locale}" is not a BCP 47 language tag.`
      : `The game is written in ${this.locale}: it needs no translation into it.`
  }
}

/** A translation file that is not one: it is left as it is. */
export class TranslationUnusable extends Schema.TaggedError<TranslationUnusable>()("TranslationUnusable", {
  file: Schema.String,
  issue: Schema.String
}) {
  override get [CliError.userMessage](): string {
    return `${this.file} is not a translation, so it was left as it is: ${this.issue}`
  }
}

/** `sumi play --locale` for a language the game has no translation file for. */
export class NoTranslation extends Schema.TaggedError<NoTranslation>()("NoTranslation", {
  locale: Schema.String,
  file: Schema.String
}) {
  override get [CliError.userMessage](): string {
    return `There is no ${this.file}: \`sumi i18n extract --locale ${this.locale}\` writes it.`
  }
}

/** The story failed while being played; what failed was printed before. */
export class StoryFailed extends Schema.TaggedError<StoryFailed>()("StoryFailed", {
  message: Schema.String
}) {
  override get [CliError.userMessage](): string {
    return `The story failed: ${this.message}`
  }
}
