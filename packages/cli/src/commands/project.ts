/** The option every command takes: which project. */
import { Project } from "@sumi/compiler/project"
import { Effect, Layer } from "effect"
import { Flag } from "effect/cli"
import { ProjectUnusable } from "../domain/Problems.ts"
import { GameModules } from "../loading/GameModules.ts"

export const projectFlag = Flag.String("project").pipe(
  Flag.withAlias("p"),
  Flag.withDescription("The project's tsconfig.json"),
  Flag.withDefault("tsconfig.json")
)

/** The project of `tsconfig`. */
export const projectLayer = (tsconfig: string) =>
  Project.layer({ tsconfig }).pipe(
    Layer.catchTag("ProjectError", (error) =>
      Layer.effect(Project, Effect.fail(new ProjectUnusable({ message: error.message }))))
  )

/** The project of `tsconfig`, and its game and stories loaded in Node. */
export const gameLayer = (tsconfig: string) => Layer.provideMerge(GameModules.layer, projectLayer(tsconfig))
