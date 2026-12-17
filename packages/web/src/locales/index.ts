/**
 * The interface catalogs Sumi comes with, one directory per locale. Each
 * loads when first needed, so a game carries all of them and reads one.
 */
import type { Messages } from "../domain/Messages.ts"

/** Loads one catalog. */
export type Catalog = () => Promise<Messages>

export const catalogs = {
  "ar-SA": () => import("./ar-SA/messages.ts").then((m) => m.messages),
  "de-DE": () => import("./de-DE/messages.ts").then((m) => m.messages),
  "en-US": () => import("./en-US/messages.ts").then((m) => m.messages),
  "es-ES": () => import("./es-ES/messages.ts").then((m) => m.messages),
  "fr-FR": () => import("./fr-FR/messages.ts").then((m) => m.messages),
  "hi": () => import("./hi/messages.ts").then((m) => m.messages),
  "id": () => import("./id/messages.ts").then((m) => m.messages),
  "ja": () => import("./ja/messages.ts").then((m) => m.messages),
  "ko": () => import("./ko/messages.ts").then((m) => m.messages),
  "pt-BR": () => import("./pt-BR/messages.ts").then((m) => m.messages),
  "ru": () => import("./ru/messages.ts").then((m) => m.messages),
  "th": () => import("./th/messages.ts").then((m) => m.messages),
  "tr": () => import("./tr/messages.ts").then((m) => m.messages),
  "vi": () => import("./vi/messages.ts").then((m) => m.messages),
  "zh-Hans": () => import("./zh-Hans/messages.ts").then((m) => m.messages),
  "zh-Hant": () => import("./zh-Hant/messages.ts").then((m) => m.messages)
} as const satisfies Readonly<Record<string, Catalog>>

export { fallback } from "./bootstrap.ts"
