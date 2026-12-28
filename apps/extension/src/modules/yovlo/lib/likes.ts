import { detectFlags } from "./analyze";
import { LIKE_TURN_MS, outboxOp } from "./outbox";
import { LIKES_ASK_OVER, storage } from "./storage";
import {
  LIKES_BACK_AFTER,
  cardText,
  hasCard,
  hasPopup,
  isCardOpen,
  isRecsPage,
  likesGone,
  pressCard,
  waitFor,
} from "./tinder";

import type { LikeState, Settings } from "./storage";

/**
 * Like for me (`actions.like`): likes the people on Tinder's stack, one card
 * per tick, and skips the user's deal-breakers and scam signs. Nothing about
 * a person is saved or sent anywhere, and nobody is judged on looks.
 */

/** Skips a day: a strict deal-breaker never burns through everyone nearby. */
const DAILY_SKIPS = 75;
/** More likes need more people to look at. */
const skipsFor = (likes: number) => Math.max(DAILY_SKIPS, likes * 3);
/** Whatever is stored: over `LIKES_ASK_OVER` only with the user's yes to it. */
const isDone = (
  today: { likes: number; skips: number },
  { likesPerDay, manyLikes }: Settings,
) => {
  const most = manyLikes ? likesPerDay : Math.min(likesPerDay, LIKES_ASK_OVER);
  return today.likes >= most || today.skips >= skipsFor(most);
};
/** At most one like in this time, so they never go out in one burst. */
export const LIKE_GAP_MS = 60_000;
/** Hands off while the user is on the page themselves. */
export const LIKE_IDLE_MS = 10_000;

/** The user's local day, so the count starts over at midnight. */
export const dayOf = (now = Date.now()) => new Date(now).toDateString();

/** Today's counts; yesterday's no longer count. */
export const likesToday = (
  { day, likes, skips }: Pick<LikeState, "day" | "likes" | "skips">,
  now = Date.now(),
) => (day === dayOf(now) ? { likes, skips } : { likes: 0, skips: 0 });

/**
 * The one-tap deal-breakers in Tinder's own words: they are stored in English
 * (`deal-breakers.ts`). English lines were checked on Tinder (2026-11);
 * Spanish and Arabic are best-effort.
 */
const SAID_AS: ReadonlyMap<string, string[]> = new Map([
  ["smoker", ["fumador", "fumadora", "مدخن", "مدخنة"]],
  ["married", ["casado", "casada", "متزوج", "متزوجة"]],
  ["long distance", ["a distancia", "larga distancia", "عن بعد"]],
  [
    "no kids",
    [
      "don't want children",
      "don't want kids",
      "childfree",
      "child free",
      "no quiero hijos",
      "no quiero tener hijos",
      "لا أريد أطفال",
      "لا أريد أطفالا",
    ],
  ],
]);

const plain = (text: string) =>
  text
    .normalize("NFKD")
    // Accents and Arabic vowel marks: "عن بُعد" is "عن بعد".
    .replace(/\p{M}/gu, "")
    .replace(/[’‘]/g, "'");

const pattern = (words: string) =>
  plain(words)
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    .replace(/[\s-]+/g, "[\\s-]+");

/** The profile says this about them: "Non-smoker" is no smoker. */
const says = (text: string, word: string) =>
  [word, ...(SAID_AS.get(word.toLowerCase()) ?? [])].some((words) =>
    new RegExp(
      `(?<!\\p{L}|\\p{N}|(?<!\\p{L})(?:non|not|not a|no|never|غير)[\\s-])${pattern(words)}(?!\\p{L}|\\p{N})`,
      "iu",
    ).test(plain(text)),
  );

/** Tinder's "Looking for" answers that clash with the user's goal. */
const CLASH: Record<Settings["intent"], RegExp> = {
  serious: /short-term fun|new friends|corto plazo|amig[oa]s/i,
  casual: /^long-term partner$|new friends|amig[oa]s/i,
  open: /new friends|amig[oa]s/i,
};

const lookingFor = (text: string) => {
  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const at = lines.findIndex((l) => /^(looking for|busco)$/i.test(l));
  // An emoji line sits between the heading and the words.
  return at < 0
    ? ""
    : (lines.slice(at + 1, at + 3).find((l) => /\p{L}{3}/u.test(l)) ?? "");
};

/** Like or skip. What the profile does not say is never a reason to skip. */
export const decideCard = (
  text: string,
  { boundaries, intent }: Pick<Settings, "boundaries" | "intent">,
): "like" | "skip" =>
  boundaries.some((b) => b.trim().length >= 3 && says(text, b.trim())) ||
  detectFlags(text).some((flag) => flag !== "link") ||
  CLASH[intent].test(lookingFor(text))
    ? "skip"
    : "like";

/** The card no key could move: left alone until another one is on top. */
let stuckOn: string | null = null;
/** A profile YOVLO opened and could not close: Pause or the user came first. */
let leftOpen: string | null = null;

/** How long a full profile gets to load. */
const PROFILE_MS = 5000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Allowed this very moment: the switch, Pause, the page and the user's hands. */
const mayAct = async (doc: Document, isUserBusy: () => boolean) => {
  const [{ actions }, { paused }] = await Promise.all([
    storage.getSettings(),
    storage.getAutomation(),
  ]);
  return (
    actions.like === "auto" &&
    !paused &&
    !doc.hidden &&
    !isUserBusy() &&
    isRecsPage(doc.location.href)
  );
};

/** One card at most. The content script calls it every few seconds. */
export const likeTick = async (doc: Document, isUserBusy: () => boolean) => {
  const settings = await storage.getSettings();
  // Touched since: that open profile is the user's now.
  if (isUserBusy()) leftOpen = null;
  if (settings.actions.like !== "auto") return;
  const state = await storage.getLikeState();
  const set = async (patch: Partial<LikeState>) => {
    // Only a change is written: each write wakes the panel.
    if (
      Object.entries(patch).some(([k, v]) => state[k as keyof LikeState] !== v)
    )
      await storage.setLikeState(patch);
  };

  const outOfLikes = () =>
    set({
      status: "outOfLikes",
      likesOutUntil: Date.now() + LIKES_BACK_AFTER,
    });
  if ((state.likesOutUntil ?? 0) > Date.now())
    return set({ status: "outOfLikes" });
  const today = likesToday(state);
  if (isDone(today, settings)) return set({ status: "done" });
  if (!(await mayAct(doc, isUserBusy))) return set({ status: "waiting" });
  if (likesGone(doc)) return outOfLikes();
  if (Date.now() - (state.likedAt ?? 0) < LIKE_GAP_MS)
    return set({ status: "running" });
  if (leftOpen !== null && !hasPopup(doc) && cardText(doc) === leftOpen)
    pressCard(doc, "close");
  leftOpen = null;
  // A popup, no card, or a profile the user opened: theirs, not ours.
  if (hasPopup(doc) || !hasCard(doc) || isCardOpen(doc))
    return set({ status: "waiting" });
  const card = cardText(doc);
  if (card === stuckOn) return set({ status: "stuck" });

  // Two Tinder windows share one count: only one works on a card at a time.
  const startedAt = Date.now();
  if (!(await outboxOp({ kind: "likeTurn", now: startedAt }))) return;
  try {
    await likeCard(doc, isUserBusy, { card, startedAt, set, outOfLikes });
  } finally {
    await outboxOp({ kind: "likeTurnEnd", at: startedAt });
  }
};

const likeCard = async (
  doc: Document,
  isUserBusy: () => boolean,
  {
    card,
    startedAt,
    set,
    outOfLikes,
  }: {
    card: string;
    startedAt: number;
    set: (patch: Partial<LikeState>) => Promise<void>;
    outOfLikes: () => Promise<void>;
  },
) => {
  // Counted again: another tab may have liked someone just before our turn.
  const [state, settings] = await Promise.all([
    storage.getLikeState(),
    storage.getSettings(),
  ]);
  const today = likesToday(state);
  if (
    isDone(today, settings) ||
    Date.now() - (state.likedAt ?? 0) < LIKE_GAP_MS
  )
    return;
  const mayGoOn = async () =>
    (await mayAct(doc, isUserBusy)) &&
    !hasPopup(doc) &&
    Date.now() - startedAt < LIKE_TURN_MS / 2;
  if (!(await mayGoOn()) || cardText(doc) !== card) return;

  // The full profile holds the "Looking for" and lifestyle lines.
  pressCard(doc, "open");
  await waitFor(() => isCardOpen(doc), PROFILE_MS);
  // The last lines may still be on their way.
  await sleep(500);
  const profile = cardText(doc);
  const isOpen = isCardOpen(doc);
  // Seconds went by: the user may have paused, left or taken over.
  if (!(await mayGoOn())) {
    leftOpen = isOpen && !isUserBusy() ? profile : null;
    return set({ status: "waiting" });
  }
  pressCard(doc, "close");
  await sleep(600);
  // Never judged on the small card alone: it hides deal-breakers.
  if (!isOpen) {
    stuckOn = card;
    return set({ status: "stuck" });
  }
  // Read first: nothing may wait between the last check and the press.
  const latest = await storage.getSettings();
  const { boundaries, intent } = latest;
  // The user may have picked a lower number in the meantime.
  if (isDone(today, latest)) return set({ status: "done" });
  if (!(await mayGoOn()) || cardText(doc) !== card)
    return set({ status: "waiting" });

  const choice = decideCard(profile, { boundaries, intent });
  pressCard(doc, choice);
  // Counted once the card is gone; the upsell or a dead key moves nothing.
  const isGone = await waitFor(
    () => cardText(doc) !== card || likesGone(doc),
    3000,
  );
  if (likesGone(doc)) return outOfLikes();
  if (!isGone) {
    stuckOn = card;
    return set({ status: "stuck" });
  }
  await storage.setLikeState({
    status: "running",
    day: dayOf(),
    likes: today.likes + (choice === "like" ? 1 : 0),
    skips: today.skips + (choice === "skip" ? 1 : 0),
    ...(choice === "like" ? { likedAt: Date.now() } : null),
  });
};
