import { intlLocale } from "@workspace/shared/utils";

/** Home page content map. Its samples are fictional people and chats. */
export const faqQuestions = [
  "willItMessageForMe",
  "whichAi",
  "isYovloADatingApp",
] as const;

/** The AI answer names YOVLO Cloud only while Plus can be bought. */
export const getFaqAnswer = (
  key: (typeof faqQuestions)[number],
  isPlusOnSale: boolean,
) =>
  key === "whichAi" && !isPlusOnSale
    ? (`faq.question.${key}.answerFree` as const)
    : (`faq.question.${key}.answer` as const);

/** What leaves only after a switch in Settings; both are off by default. */
export const switchedOnItems = ["sync", "stats"] as const;
export const leavesItems = ["draft", ...switchedOnItems] as const;

/** The sample date: a Saturday at 7 PM. */
const SAMPLE_DATE = Date.UTC(2026, 11, 26, 19);

export const sampleDate = (
  locale: string,
  options: Intl.DateTimeFormatOptions,
) =>
  new Intl.DateTimeFormat(intlLocale(locale), {
    ...options,
    timeZone: "UTC",
  }).format(SAMPLE_DATE);
