import {
  chatLanguage,
  detectDialect,
  otherLanguage,
  otherLanguageOf,
  textLanguage,
} from "./language";
import { isOwn } from "./own";

import type { ChatLanguage, Dialect } from "./language";
import type { Conversation, Settings } from "./storage";

/**
 * The languages the user writes, each in one accent ("ar-SA", "en-GB").
 * The match's words pick the language; the accent is always the user's.
 */

/** Languages on offer, with the countries whose way of writing differs. */
export const ACCENTS: Record<string, readonly string[]> = {
  ar: "SA AE KW QA BH OM YE IQ JO LB SY PS EG SD LY TN DZ MA".split(" "),
  en: ["US", "GB", "AU", "CA", "IE", "NZ", "IN", "ZA"],
  es: ["ES", "MX", "AR", "CO", "CL", "PE"],
  fr: ["FR", "CA", "BE", "CH"],
  de: ["DE", "AT", "CH"],
  pt: ["BR", "PT"],
  it: [],
  nl: ["NL", "BE"],
  tr: [],
  ru: [],
  uk: [],
  pl: [],
  sv: [],
  el: [],
  he: [],
  fa: ["IR", "AF"],
  ur: [],
  hi: [],
  id: [],
  ms: [],
  fil: [],
  th: [],
  vi: [],
  ja: [],
  ko: [],
  zh: ["CN", "TW", "HK"],
};

/** The dialect words and examples that fit each Arab country, when known. */
const FAMILY: Array<[Dialect, string]> = [
  ["gulf", "SA AE KW QA BH OM"],
  ["iraqi", "IQ"],
  ["egyptian", "EG"],
  ["levantine", "JO LB SY PS"],
  ["maghrebi", "LY TN DZ MA"],
];

/** The country offered first to someone who writes each dialect. */
const COUNTRY: Record<Dialect, string> = {
  gulf: "SA",
  egyptian: "EG",
  levantine: "SY",
  iraqi: "IQ",
  maghrebi: "MA",
  msa: "SA",
};

export const languageOf = (tag: string) => tag.split("-")[0]!;
export const countryOf = (tag: string) => tag.split("-")[1];

/** Saved accents as the app reads them: known ones, one per language. */
export const readAccents = (saved: unknown): string[] => {
  const tags = (Array.isArray(saved) ? saved : []).filter(isAccent);
  return tags.filter(
    (tag, i) =>
      tags.findIndex((other) => languageOf(other) === languageOf(tag)) === i,
  );
};

export const isAccent = (tag: unknown): tag is string => {
  if (typeof tag !== "string") return false;
  const [language = "", country, ...rest] = tag.split("-");
  const countries = Object.hasOwn(ACCENTS, language)
    ? ACCENTS[language]
    : undefined;
  if (!countries || rest.length) return false;
  return country === undefined || countries.includes(country);
};

/** Puts one accent in the list, in place of the one its language had. */
export const withAccent = (accents: string[], tag: string) =>
  accents.some((a) => languageOf(a) === languageOf(tag))
    ? accents.map((a) => (languageOf(a) === languageOf(tag) ? tag : a))
    : [...accents, tag];

/** "Arabic", "الفرنسية": in the panel's language. */
export const languageName = (tag: string, locale: string) =>
  new Intl.DisplayNames([locale], { type: "language" }).of(languageOf(tag)) ??
  tag;

/** "Saudi Arabia", "بريطانيا"; the short name where there is one. */
export const countryName = (country: string, locale: string) =>
  new Intl.DisplayNames([locale], { type: "region", style: "short" }).of(
    country,
  ) ?? country;

/** How an accent is named to the model. */
export const accentForAi = (tag: string) => {
  const country = countryOf(tag);
  if (!country) return languageName(tag, "en");
  return languageOf(tag) === "ar"
    ? `the everyday spoken Arabic of ${countryName(country, "en")}`
    : (new Intl.DisplayNames(["en"], { type: "language" }).of(tag) ?? tag);
};

/** The dialect an accent belongs to; "msa" when none is known for sure. */
export const dialectOf = (tag: string): Dialect => {
  const country = countryOf(tag);
  if (!country) return "msa";
  return FAMILY.find(([, codes]) => codes.includes(country))?.[0] ?? "msa";
};

/**
 * A chat's language, written in the user's own accent. This chat's own pick
 * comes first, then the one from Settings; with neither, the chat decides.
 */
export const spokenLanguage = (
  c: Pick<Conversation, "messages" | "accent">,
  { locale, accents }: Pick<Settings, "locale" | "accents">,
): ChatLanguage => {
  const language = chatLanguage(c, locale);
  const theirs = c.messages
    .filter((m) => m.role === "them")
    .map((m) => m.content);
  // A chat in Arabizi: only their latest message can say otherwise.
  const other = language.arabizi
    ? otherLanguage(theirs.at(-1) ?? "", [])
    : otherLanguageOf(theirs, othersIn(accents));
  // Not on the user's list: followed all the same, in no accent.
  if (other)
    return {
      ...language,
      dialect: undefined,
      accent: accents.find((tag) => languageOf(tag) === other) ?? other,
      isOther: true,
    };

  const spoken = language.arabizi ? "ar" : language.lang;
  const isSpoken = (tag: string) =>
    languageOf(tag) === spoken && countryOf(tag) !== undefined;
  const own = accents.find(isSpoken);
  // Off the list in Settings: this chat's pick goes with it.
  if (!own) return language;
  const accent = readAccents([c.accent]).find(isSpoken) ?? own;
  return {
    ...language,
    accent,
    ...(language.lang === "ar" && { dialect: dialectOf(accent) }),
  };
};

/** The user's languages beyond the ones everybody gets. */
export const othersIn = (accents: string[]) =>
  accents
    .map(languageOf)
    .filter((code) => code !== "ar" && code !== "en" && code !== "es");

/** The accent the user's Arabic has, if they picked one. */
export const arabicIn = (accents: string[]) =>
  accents.find((tag) => languageOf(tag) === "ar" && countryOf(tag));

/** A waiting Arabic draft in another dialect than the user now writes. */
export const isOldAccent = (text: string, accents: string[]) => {
  const own = arabicIn(accents);
  const mine = own ? dialectOf(own) : "msa";
  const written = detectDialect(text);
  return mine !== "msa" && written !== "msa" && written !== mine;
};

/**
 * The accent to offer for a language: for Arabic the dialect the user already
 * writes, with the country from the browser's languages when it agrees.
 */
export const suggestAccent = (
  language: string,
  conversations: Conversation[],
  browserLanguages: readonly string[] = navigator.languages,
): string => {
  const countries = ACCENTS[language] ?? [];
  if (!countries.length) return language;
  const fromBrowser = browserLanguages.find(
    (tag) => languageOf(tag) === language && countryOf(tag) && isAccent(tag),
  );
  if (language !== "ar") return fromBrowser ?? `${language}-${countries[0]}`;
  const written = writtenDialect(conversations);
  if (fromBrowser && (!written || dialectOf(fromBrowser) === written))
    return fromBrowser;
  return `ar-${COUNTRY[written ?? "msa"]}`;
};

/** The dialect of the user's own Arabic messages, once there are a few. */
export const writtenDialect = (
  conversations: Conversation[],
): Dialect | undefined => {
  const mine = conversations
    .flatMap((c) => c.messages.filter((m) => isOwn(c, m)))
    .map((m) => m.content)
    .filter((text) => textLanguage(text, []) === "ar")
    .slice(-200);
  const dialect = detectDialect(mine.join("\n"));
  return mine.length < 3 || dialect === "msa" ? undefined : dialect;
};
