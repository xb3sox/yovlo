/**
 * The Dates screen's upcoming view, grouped. Pure: the clock is a parameter.
 */
import { intlLocale } from "@workspace/shared/utils";

import { datesOf, whenOf } from "./journey";

import type { Conversation } from "./storage";

export interface DatesView {
  /** Earliest confirmed date with a readable time that is still ahead. */
  featured: Conversation | null;
  /** Proposed dates with a readable time: waiting for a yes. */
  needsStep: Conversation[];
  /** Dates whose day cannot be read; always listed last. */
  undated: Conversation[];
  /** Other confirmed upcoming dates. */
  confirmed: Conversation[];
  /** Calendar days from now to the featured date (0 = today). */
  featuredDays: number;
}

export const startOfDay = (ms: number) => {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

/** Whole calendar days from `now` to `at` in local time (23:00 → 01:00 = 1). */
export const dayDiff = (at: number, now: number) =>
  Math.round((startOfDay(at) - startOfDay(now)) / 86_400_000);

/** "tomorrow", "Tuesday" or "14 March", whichever is clear from today. */
export const dayName = (at: number, now: number, locale: string) => {
  const days = dayDiff(at, now);
  return days < 2
    ? new Intl.RelativeTimeFormat(intlLocale(locale), {
        numeric: "auto",
      }).format(days, "day")
    : new Intl.DateTimeFormat(
        intlLocale(locale),
        days < 7 ? { weekday: "long" } : { day: "numeric", month: "long" },
      ).format(at);
};

/** Split the upcoming dates (soonest first) into the three groups. */
export const datesView = (
  conversations: Conversation[],
  now = Date.now(),
): DatesView => {
  const { upcoming } = datesOf(conversations, now);
  const needsStep: Conversation[] = [];
  const undated: Conversation[] = [];
  const confirmed: Conversation[] = [];
  let featured: Conversation | null = null;

  for (const c of upcoming) {
    const d = c.date;
    if (!d) continue;
    const when = whenOf(d.when);
    if (when === null) {
      undated.push(c);
    } else if (d.stage !== "confirmed") {
      needsStep.push(c);
    } else if (featured === null && when > now) {
      featured = c;
    } else {
      confirmed.push(c);
    }
  }

  const at = whenOf(featured?.date?.when);
  const featuredDays = at === null ? 0 : dayDiff(at, now);
  return { featured, needsStep, confirmed, undated, featuredDays };
};

/** Asked for two weeks after the date, then never again. */
const ASK_FOR = 14 * 86_400_000;

/** The latest confirmed date that is over and has no answer yet. */
export const metToAsk = (conversations: Conversation[], now = Date.now()) =>
  datesOf(conversations, now).past.find(
    ({ date }) =>
      date?.stage === "confirmed" &&
      date.met === undefined &&
      (whenOf(date.when) ?? 0) > now - ASK_FOR,
  );

/**
 * What a date's pill says. A yes to a time YOVLO cannot read ("Sat 7 pm?")
 * is "Yes · day open", never "Confirmed" beside "Day not set".
 */
export type DateLabel = "proposed" | "agreed" | "confirmed";

export const dateLabel = (date: {
  stage: "proposed" | "confirmed";
  when?: string;
}): DateLabel =>
  date.stage !== "confirmed"
    ? "proposed"
    : whenOf(date.when) === null
      ? "agreed"
      : "confirmed";

/** Pill tone per label: only a confirmed date is final, the rest is a draft. */
export const DATE_TONE = {
  confirmed: "success",
  agreed: "draft",
  proposed: "draft",
} as const satisfies Record<DateLabel, string>;
