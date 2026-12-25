import { detectFlags } from "./analyze";
import { fakeSigns, fakeVerdict } from "./fake";
import { misfit } from "./prefs";
import { TASTE_READY, cardTraits, tasteFit } from "./taste";

import type { CardSignals } from "./platforms";
import type { CardInfo, Preferences } from "./prefs";
import type { Activity, Profile, Settings } from "./storage";
import type { Taste } from "./taste";

/** The user's picks and the opened card they're checked against. */
export interface Fit {
  card: CardInfo;
  prefs: Preferences;
  intent: Settings["intent"];
  /** Learned taste; only used once it has enough of the user's own swipes. */
  taste?: Taste;
  /** Badge and photo count of the opened card, for the fake checks. */
  signals?: CardSignals;
}

/** Below this the card clearly isn't the user's type (mean leaning). */
const SKIP_BELOW = -0.7;
/** Above this (3+ known traits) the card is very much the user's type. */
const STAR_ABOVE = 0.6;

/**
 * Smart swipe decision for one card. Passes on the user's boundaries, on
 * bios that push off-app/money (scam patterns) and on cards that miss the
 * user's picks; likes everyone else, labelling shared interests. No
 * judging on looks, body or ethnicity.
 */
export const decideSwipe = (
  profileText: string,
  boundaries: Settings["boundaries"],
  me: Pick<Profile, "interests"> | null,
  fit?: Fit,
) => {
  const text = profileText.toLowerCase();
  const boundary = boundaries.find(
    (word) =>
      word.trim().length >= 3 && text.includes(word.trim().toLowerCase()),
  );

  if (boundary) {
    return { direction: "pass" as const, label: `✗ ${boundary}` };
  }

  const scam = detectFlags(profileText).find((f) => f !== "link");

  if (scam) {
    return { direction: "pass" as const, label: `✗ ${scam}`, scam };
  }

  // Fake account: clear signs skip it; borderline ones go to the AI (engine).
  const signs = fit?.signals ? fakeSigns(profileText, fit.signals) : [];
  const verdict = fakeVerdict(signs);

  if (verdict === "fake") {
    return { direction: "pass" as const, label: "✗ fake", fake: signs };
  }

  const miss = fit ? misfit(fit.card, fit.prefs, fit.intent) : null;

  if (miss) {
    return { direction: "pass" as const, label: `✗ ${miss}`, miss };
  }

  const taste =
    fit?.taste && fit.taste.swipes >= TASTE_READY
      ? tasteFit(cardTraits(profileText), fit.taste)
      : null;

  // Two known traits at least: one alone is too thin to skip anyone.
  if (taste && taste.known >= 2 && taste.score < SKIP_BELOW) {
    return { direction: "pass" as const, label: "✗ taste" };
  }

  const shared = (me?.interests ?? []).filter((i) =>
    text.includes(i.toLowerCase()),
  );

  // Why it's a like: interests in common first, then what fits their taste.
  const why = [...new Set([...shared, ...(taste?.best ?? [])])].slice(0, 2);
  // Worth a Super Like: strongly the user's type, or verified with a lot in
  // common (and not against their taste). Never on a borderline card.
  const star =
    signs.length === 0 &&
    ((taste !== null && taste.known >= 3 && taste.score >= STAR_ABOVE) ||
      (Boolean(fit?.signals?.verified) &&
        shared.length >= 2 &&
        (taste?.score ?? 0) >= 0));

  return {
    direction: "like" as const,
    label: `♥${fit?.signals?.verified ? " ✓" : ""}${why.length ? ` ${why.join(", ")}` : ""}`,
    unsure: verdict === "unsure",
    star,
  };
};

const SWIPES = new Set(["like", "superLike", "pass"]);

/** Auto-swipes since local midnight (the cap is per day). */
export const swipedToday = (activity: Activity[], now = Date.now()) => {
  const midnight = new Date(now).setHours(0, 0, 0, 0);
  return activity.filter((a) => a.at >= midnight && SWIPES.has(a.kind)).length;
};

/** Super Likes YOVLO used since local midnight. */
export const starredToday = (activity: Activity[], now = Date.now()) => {
  const midnight = new Date(now).setHours(0, 0, 0, 0);
  return activity.filter(
    (a) => a.at >= midnight && a.kind === "superLike" && a.via === "auto",
  ).length;
};

const today = (now = new Date()) => now.toISOString().slice(0, 10);

/** The first picked Explore category not swiped through today. */
export const nextHub = (
  picked: string[],
  done: Record<string, string> = {},
  day = today(),
) => picked.find((hub) => done[hub] !== day) ?? null;

/** Auto-swipe may act right now: swipe on Auto, not paused, a visible tab. */
export const swipeAllowed = (
  settings: Pick<Settings, "actions">,
  paused: boolean,
  hidden: boolean,
) => settings.actions.swipe === "auto" && !paused && !hidden;

/** Same swipe card: name and age match (both unknown counts as the same). */
export const sameCard = (
  a: { name?: string; age?: number },
  b: { name?: string; age?: number },
) => a.name === b.name && a.age === b.age;
