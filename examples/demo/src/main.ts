/** The page: the game in Sumi's player, with every translation in `../locales`. */
import { run } from "@sumi/web"
import "@sumi/web/theme.css"
import { stories, updates } from "virtual:sumi/stories"
import game from "./game.ts"

/** `../locales/<tag>/story.json`, loaded by tag when chosen: a new translation is a new file and nothing else. */
const translations = Object.fromEntries(
  Object.entries(import.meta.glob("../locales/*/story.json", { import: "default" }))
    .map(([file, load]) => [file.split("/").at(-2)!, load])
)

run(document.body, { game, stories, updates, translations })
