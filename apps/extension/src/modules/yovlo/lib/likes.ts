import { detectFlags } from "./analyze";
import { LIKE_TURN_MS, outboxOp } from "./outbox";
import { LIKES_ASK_OVER, PACE_ASK_OVER, storage } from "./storage";
import { cardTraits, notMyType } from "./taste";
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

import type { LikeState, LikeWho, Settings } from "./storage";
import type { Taste } from "./taste";

/**
 * Like for me (`actions.like`): likes the people on Tinder's stack, one card
 * per tick. Everyone, or with "My type" all but those with something the user
 * almost always passes on. Nothing about a person is saved or sent anywhere,
 * and nobody is judged on looks.
 */

/** Skips a day with "My type": one clear no never burns through everyone nearby. */
const DAILY_SKIPS = 75;
/** More likes need more people to look at. */
const skipsFor = (likes: number) => Math.max(DAILY_SKIPS, likes * 3);
/** Whatever is stored: over `LIKES_ASK_OVER` only with the user's yes to it. */
const isDone = (
  today: { likes: number; skips: number },
  { likesPerDay, manyLikes, likeWho }: Settings,
) => {
  const most = manyLikes ? likesPerDay : Math.min(likesPerDay, LIKES_ASK_OVER);
  return (
    today.likes >= most ||
    (likeWho === "myType" && today.skips >= skipsFor(most))
  );
};
/** The day ended on skips, below the number the user picked. */
export const isSkippedOut = (
  today: { likes: number; skips: number },
  settings: Settings,
) =>
  isDone(today, settings) &&
  !isDone({ likes: today.likes, skips: 0 }, settings);
/** From the start of one like or pass to the next, at the user's pace. */
export const likeGap = ({
  likesPerMinute,
  manyLikes,
}: Pick<Settings, "likesPerMinute" | "manyLikes">) =>
  60_000 /
  (manyLikes ? likesPerMinute : Math.min(likesPerMinute, PACE_ASK_OVER));
/** Hands off while the user is on the page themselves. */
export const LIKE_IDLE_MS = 10_000;

/** The user's local day, so the count starts over at midnight. */
export const dayOf = (now = Date.now()) => new Date(now).toDateString();

/** Today's counts; yesterday's no longer count. */
export const likesToday = (
  {
    day,
    likes,
    skips,
    why,
  }: Pick<LikeState, "day" | "likes" | "skips" | "why">,
  now = Date.now(),
) =>
  day === dayOf(now)
    ? { likes, skips, why: why ?? {} }
    : { likes: 0, skips: 0, why: {} };

/** The one reason that is not the user's own doing. */
export const SKIP_AGE = "@age";

/** Why this person is passed on, in the profile's own words; null likes them. */
export const whySkip = (
  text: string,
  who: LikeWho | undefined,
  taste: Taste,
): string | null => {
  // No setting changes this one.
  if (detectFlags(text).includes("underage")) return SKIP_AGE;
  return who === "myType" ? notMyType(cardTraits(text), taste) : null;
};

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
  if (Date.now() - (state.swipedAt ?? 0) < likeGap(settings))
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
    Date.now() - (state.swipedAt ?? 0) < likeGap(settings)
  )
    return;
  const mayGoOn = async () =>
    (await mayAct(doc, isUserBusy)) &&
    !hasPopup(doc) &&
    Date.now() - startedAt < LIKE_TURN_MS / 2;
  if (!(await mayGoOn()) || cardText(doc) !== card) return;

  // Only the full profile says their age in words, and how they live.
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
  // Never judged on the small card alone: it hides most of it.
  if (!isOpen) {
    stuckOn = card;
    return set({ status: "stuck" });
  }
  // Read first: nothing may wait between the last check and the press.
  const taste = await storage.getTaste();
  const latest = await storage.getSettings();
  // The user may have picked a lower number in the meantime.
  if (isDone(today, latest)) return set({ status: "done" });
  if (!(await mayGoOn()) || cardText(doc) !== card)
    return set({ status: "waiting" });

  const why = whySkip(profile, latest.likeWho, taste);
  const choice = why === null ? "like" : "skip";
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
  // Read again: Forget may have cleared them since this card came up.
  const { why: reasons } = likesToday(await storage.getLikeState());
  await storage.setLikeState({
    status: "running",
    day: dayOf(),
    likes: today.likes + (choice === "like" ? 1 : 0),
    skips: today.skips + (choice === "skip" ? 1 : 0),
    why: why ? { ...reasons, [why]: (reasons[why] ?? 0) + 1 } : reasons,
    // A pass takes its turn too, so the pace is the same for all. From its
    // start, or a slow profile would slow the pace down twice.
    swipedAt: startedAt,
  });
};
