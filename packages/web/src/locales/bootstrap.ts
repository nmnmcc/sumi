/**
 * What the interface can say before any catalog loads: the language it falls
 * back to, and that the game could not start, in each language it speaks.
 * `run` says it when the game fails to start, and so does the boot script of
 * a single-file game whose parts fail to load (`@sumi/web/bootstrap`), so
 * this module is small and loads nothing.
 */
import type { Direction } from "../domain/Language.ts"
import { direction, negotiate } from "../domain/Locale.ts"

/** The interface's language when none of the player's languages has a catalog. */
declare global {
  /**
   * Lasting names for a page's asset URLs, for saves (`AssetNames` of
   * `@sumi/core`): set by a single-file game's boot script (SPEC.md 7.1),
   * whose Blob URLs last only as long as the page.
   */
  var __sumiAssetNames: {
    readonly nameOf: (url: string) => string
    readonly urlOf: (name: string) => string
  } | undefined
}

export const fallback = "en-US"

/** "The game could not start", by locale: one for each catalog. */
export const cannotStart: Readonly<Record<string, string>> = {
  "ar-SA": "تعذّر تشغيل اللعبة.",
  "de-DE": "Das Spiel konnte nicht gestartet werden.",
  "en-US": "The game couldn’t start.",
  "es-ES": "No se ha podido iniciar el juego.",
  "fr-FR": "Le jeu n’a pas pu démarrer.",
  "hi": "खेल शुरू नहीं हो सका।",
  "id": "Game tidak dapat dimulai.",
  "ja": "ゲームを開始できませんでした。",
  "ko": "게임을 시작할 수 없습니다.",
  "pt-BR": "Não foi possível iniciar o jogo.",
  "ru": "Не удалось запустить игру.",
  "th": "ไม่สามารถเริ่มเกมได้",
  "tr": "Oyun başlatılamadı.",
  "vi": "Không thể khởi động trò chơi.",
  "zh-Hans": "游戏无法启动。",
  "zh-Hant": "遊戲無法啟動。"
}

/**
 * Says in `element` that the game could not start, in the first of
 * `languages` (the browser's) there is a sentence for, and why, as the
 * runtime puts it: a developer's message, in English.
 */
export const showCannotStart = (element: Element, languages: ReadonlyArray<string>, why: string): void => {
  const locale = negotiate(languages, Object.keys(cannotStart)) ?? fallback
  const said = Object.assign(document.createElement("p"), {
    lang: locale,
    dir: direction(locale) satisfies Direction,
    textContent: cannotStart[locale]!
  })
  const detail = Object.assign(document.createElement("pre"), { lang: "en", dir: "ltr", textContent: why })
  element.replaceChildren(said, detail)
}
