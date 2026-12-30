import { browser } from "wxt/browser";

import { chatLanguage, detectDialect, languageOfText } from "./language";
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

/** What the browser's detector calls languages we name differently. */
const DETECTED_AS: Record<string, string> = { iw: "he", tl: "fil" };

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
export const spokenLanguage = async (
  c: Pick<Conversation, "messages" | "accent">,
  { locale, accents }: Pick<Settings, "locale" | "accents">,
): Promise<ChatLanguage> => {
  const language = chatLanguage(c, locale);
  const other = language.arabizi ? undefined : await otherLanguage(c, accents);
  if (other)
    return { ...language, dialect: undefined, accent: other, isOther: true };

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

/** How many of these the word lists can't tell apart. */
export const othersIn = (accents: string[]) =>
  accents.filter((tag) => !LISTED.has(languageOf(tag))).length;

/** A waiting Arabic draft in another dialect than the user now writes. */
export const isOldAccent = (text: string, accents: string[]) => {
  const own = accents.find((tag) => languageOf(tag) === "ar" && countryOf(tag));
  const written = detectDialect(text);
  return own !== undefined && written !== "msa" && written !== dialectOf(own);
};

/** Languages the word lists in `language.ts` tell apart themselves. */
const LISTED = new Set(["ar", "en", "es"]);

/** Fewer letters than this say too little about a language nobody listed. */
const ENOUGH = 20;

/**
 * Another language the match writes in, in the user's accent when they listed
 * it. The browser tells which, on this computer. For a listed one, a guess it
 * isn't sure of counts when the words say nothing else; for the rest it must
 * be sure, and the words must not be Arabic or English.
 */
const otherLanguage = async (
  { messages }: Pick<Conversation, "messages">,
  accents: string[],
): Promise<string | undefined> => {
  const mine = accents.filter((tag) => !LISTED.has(languageOf(tag)));
  const theirs = messages
    .filter((m) => m.role === "them")
    .slice(-3)
    .map((m) => m.content);
  if (!theirs.length) return undefined;
  const text = theirs.join("\n");
  const known = languageOfText(text);
  try {
    const { isReliable, languages } = await browser.i18n.detectLanguage(text);
    const detected = languages[0]?.language.split("-")[0] ?? "";
    const code = DETECTED_AS[detected] ?? detected;
    const found = mine.find((tag) => languageOf(tag) === code);
    if (found) return isReliable || !known ? found : undefined;
    const isSure =
      isReliable &&
      known !== "ar" &&
      known !== "en" &&
      (text.match(/\p{L}/gu)?.length ?? 0) >= ENOUGH;
    return isSure && isAccent(code) && !LISTED.has(code) ? code : undefined;
  } catch {
    return undefined;
  }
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
    .filter((text) => languageOfText(text) === "ar")
    .slice(-200);
  const dialect = detectDialect(mine.join("\n"));
  return mine.length < 3 || dialect === "msa" ? undefined : dialect;
};
