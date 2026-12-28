import { RtlLocales } from "@workspace/i18n";

import type { ParseKeys } from "@workspace/i18n";

/** YOVLO's strings live in the shared `extension` namespace of @workspace/i18n. */
export const NAMESPACE = "extension";

export type TranslationKey = ParseKeys<typeof NAMESPACE>;

/** The panel's languages. Drafts follow the chat's own (`language.ts`). */
export type Locale = "en" | "ar";

/** A name that is never translated. */
export const BRAND = "YOVLO";

export const isRtl = (locale: string) => RtlLocales.has(locale);

/** Any i18n language → a YOVLO locale (Arabic, else English). */
export const toLocale = (language?: string): Locale =>
  language?.startsWith("ar") ? "ar" : "en";
