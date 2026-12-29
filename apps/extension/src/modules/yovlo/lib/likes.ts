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

import type { FlagCode } from "./analyze";
import type { LikeState, Settings } from "./storage";

/**
 * Like for me (`actions.like`): likes the people on Tinder's stack, one card
 * per tick, and skips only the user's deal-breakers, another goal and money scams. Nothing about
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
/** The day ended on skips, below the number the user picked. */
export const isSkippedOut = (
  today: { likes: number; skips: number },
  settings: Settings,
) =>
  isDone(today, settings) &&
  !isDone({ likes: today.likes, skips: 0 }, settings);
/** At most one like in this time, so they never go out in one burst. */
export const LIKE_GAP_MS = 60_000;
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

/**
 * The one-tap deal-breakers in Tinder's own words: they are stored in English
 * (`deal-breakers.ts`). English lines were checked on Tinder (2026-11);
 * Spanish and Arabic are best-effort. Plurals count only after "we": a bare
 * "fumadores" or "متزوجين" is nearly always about other people.
 */
const SAID_AS: ReadonlyMap<string, string[]> = new Map([
  [
    "smoker",
    [
      "fumador",
      "fumadora",
      "somos fumadores",
      "somos fumadoras",
      "مدخن",
      "مدخنة",
      "نحن مدخنين",
      "احنا مدخنين",
    ],
  ],
  [
    "married",
    [
      "casado",
      "casada",
      "somos casados",
      "somos casadas",
      "estamos casados",
      "estamos casadas",
      "متزوج",
      "متزوجة",
      "متجوز",
      "متجوزة",
      "نحن متزوجين",
      "احنا متزوجين",
    ],
  ],
  // Spanish names the relationship: study and running are "a distancia" too.
  [
    "long distance",
    [
      "relación a distancia",
      "relaciones a distancia",
      "relación de larga distancia",
      "amor a distancia",
      "عن بعد",
    ],
  ],
  [
    "no kids",
    [
      "don't want children",
      "don't want kids",
      "childfree",
      "child free",
      "no quiero hijos",
      "no quiero tener hijos",
      "no quiero niños",
      "no quiero tener niños",
      "لا أريد أطفال",
      "لا أريد أطفالا",
      "لا أريد الأطفال",
      "لا أريد أولاد",
      "ما أريد أطفال",
      "لا أريد الإنجاب",
      "لا أرغب في الإنجاب",
      "ما أبي أطفال",
      "ما أبي عيال",
      "ما أبغى أطفال",
      "ما أبغى عيال",
      "ما بدي أطفال",
      "ما بدي أولاد",
      "مش عايز أطفال",
      "مش عايزة أطفال",
      "مش عاوز أطفال",
      "مش عاوزة أطفال",
    ],
  ],
]);

const plain = (text: string) =>
  text
    .normalize("NFKD")
    // Accents and Arabic vowel marks: "عن بُعد" is "عن بعد".
    .replace(/\p{M}/gu, "")
    .replace(/[’‘]/g, "'");

/** For the one-tap ones only: "مدخنه" is "مدخنة". Typed words stay exact. */
const folded = (text: string) =>
  plain(text).replace(/ـ/g, "").replace(/ة/g, "ه").replace(/ى/g, "ي");

const pattern = (words: string) =>
  plain(words)
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    .replace(/[\s-]+/g, "[\\s-]+");

/** "No kids" in a bio means they have none, not that they want none. */
const NOT_LITERAL = new Set(["no kids"]);

/**
 * Denied, or said about someone else: "Non-smoker", "Not into long distance",
 * "If you're married". Only these words may sit in between: "Don't mind long
 * distance" and "Not your average smoker" deny nothing.
 */
const DENIED =
  "(?:non|not|no|never|without|don't|dont|doesn't|isn't|if you(?:'re| are)?|غير|لا|ليس|ليست|لست|مو|مش|بدون|بلا)";
const BETWEEN =
  "(?:a|an|any|into|in|looking|for|interested|up|open|to|here|do|date|dating|be|want|longer|ابحث|اريد|احب|عن|مهتم|مهتمة|في|اي)";
const NOT_SAID = `(?<!\\p{L})${DENIED}[ \\t-]+(?:${BETWEEN}[ \\t-]+){0,3}`;

/**
 * More ways to deny a one-tap deal-breaker, in all three languages. Written
 * without accents and hamza, as the text is read; Arabic glues "و" on.
 */
const MORE_DENIED =
  "(?:ni|sin|nunca|jamas|tampoco|nada de|ex|odio|detesto|abstenerse|si (?:eres|estas|sos)|ما|ماني|مب|لو|اذا|ممنوع|اكره)";
const MORE_BETWEEN =
  "(?:been|soy|estoy|eres|estas|he|sido|estado|ser|sea|un|una|el|la|al|los|las|a|de|que|me|te|gusta|gustan|quiero|busco|مهتمه|من|انا|انت|انتي|كنت|اني|انني|احد|شخص|واحد)";
const NOT_SAID_ONE_TAP = `(?<!\\p{L})و?(?:${DENIED}|${MORE_DENIED})[ \\t-]+(?:(?:${BETWEEN}|${MORE_BETWEEN})[ \\t-]+){0,3}`;

/** Turned down after the word: "Fumadores abstenerse", "مدخن؟ لا شكرا". */
const TURNED_DOWN =
  "[ \\t]*(?:[:,?؟][ \\t]*)?(?:abstener|abstengan|no,? gracias|لا شكرا|ممنوع)|[ \\t]*:[ \\t]*no(?!\\p{L})";

/** Words around a one-tap deal-breaker that give it another meaning. */
const OTHER_MEANING: ReadonlyMap<string, { before?: string; after?: string }> =
  new Map([
    // "Married to my job".
    [
      "married",
      {
        after:
          "[ \\t]+con[ \\t]+(?:mi|el|la)[ \\t]+(?:trabajo|carrera|profesion|empresa|negocio)(?!\\p{L})",
      },
    ],
    // Remote work or study, not a relationship.
    [
      "long distance",
      {
        before: "(?:اعمل|عمل|العمل|دوامي|شغلي|ادرس|دراستي|الدراسه)[ \\t]+",
      },
    ],
    // Not yet is not never.
    [
      "no kids",
      {
        after:
          "[ \\t]+(?:todavia|aun|ahora|por ahora|de momento|الان|حاليا|بعد)(?!\\p{L})",
      },
    ],
  ]);

/** The regex for one word or phrase as a profile would say it. */
const saying = (key: string, words: string) => {
  if (!SAID_AS.has(key))
    return `(?<!\\p{L}|\\p{N}|${NOT_SAID})${pattern(words)}(?!\\p{L}|\\p{N})`;
  const said = folded(words);
  // Arabic glues "and" and "the" on: "والمدخن".
  const glued = /^\p{Script=Arabic}/u.test(said) ? "و?(?:ال)?" : "";
  const { before, after } = OTHER_MEANING.get(key) ?? {};
  const not = [
    `(?<!\\p{L}|\\p{N}|${NOT_SAID_ONE_TAP}${before ? `|${before}` : ""})`,
    `(?!\\p{L}|\\p{N}|${TURNED_DOWN}${after ? `|${after}` : ""})`,
  ] as const;
  return `${not[0]}${glued}${pattern(said)}${not[1]}`;
};

/** Tinder's own headings: on every profile that answers them, yes or no. */
const HEADING = /^(?:smoking|drinking|pets|workout|التدخين|الشرب)$/i;
const ANSWERS_NO =
  /^(?:non|not|no|none|never|sober|don't|pet-free|trying to quit|غير|لا)(?!\p{L})/iu;

/** The words under a heading; an emoji line can sit in between. */
const answerTo = (lines: string[], at: number) =>
  lines.slice(at + 1, at + 3).find((line) => /\p{L}{2}/u.test(line)) ?? "";

/** The profile says this about them: "Non-smoker" is no smoker. */
const says = (text: string, word: string) => {
  const key = word.toLowerCase();
  const lines = linesOf((SAID_AS.has(key) ? folded : plain)(text));
  const whole = lines.join("\n");
  const isDeniedHeading = (index: number) => {
    const at = whole.slice(0, index).split("\n").length - 1;
    return (
      HEADING.test(lines[at] ?? "") && ANSWERS_NO.test(answerTo(lines, at))
    );
  };
  return [
    ...(NOT_LITERAL.has(key) ? [] : [word]),
    ...(SAID_AS.get(key) ?? []),
  ].some((words) =>
    [...whole.matchAll(new RegExp(saying(key, words), "giu"))].some(
      ({ index }) => !isDeniedHeading(index),
    ),
  );
};

/**
 * Scam signs in a bio: money only. The chat rules (`detectFlags`) also flag a
 * handle or a number, which half of all bios have. In Arabic they flag bare
 * words like "money", so there it takes a request or a promise with it.
 */
const MONEY_FLAGS: ReadonlySet<FlagCode> = new Set<FlagCode>([
  "crypto",
  "investment",
  "money",
]);
const BARE_WORDS = /استثمار|أرباح|فلوس|سلف[ةه]?|تحويل/g;
const PROMISE =
  /(?:استثمار|أرباح)[^.\n]{0,40}(?:يومي|أسبوعي|مضمون)|(?:يومي|أسبوعي|مضمون)[^.\n]{0,40}(?:استثمار|أرباح)/;

const REQUEST =
  /سلفني|سلفيني|(?<!(?:ما|لا|مو|مش)\s)(?:[أا]رسل|حو[ّ]?ل|[أا]?عطي?ني|[أا]عطوني|[أا]حتاج|محتاج|[أا]بي|[أا]بغى|[أا]دفع)[^.\n]{0,24}(?:فلوس|سلف|تحويل|مبلغ)/;

const isMoneyScam = (text: string) =>
  PROMISE.test(text) ||
  REQUEST.test(text) ||
  detectFlags(text.replace(BARE_WORDS, " ")).some((f) => MONEY_FLAGS.has(f));

/** Tinder's "Looking for" answers that clash with a goal the user picked. */
const CLASH: Partial<Record<Settings["intent"], RegExp>> = {
  serious: /short-term fun|new friends|corto plazo|amig[oa]s/i,
  casual: /^long-term partner$|new friends|amig[oa]s/i,
};

const linesOf = (text: string) =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

const lookingFor = (text: string) => {
  const lines = linesOf(text);
  const at = lines.findIndex((l) => /^(looking for|busco)$/i.test(l));
  return at < 0 ? "" : answerTo(lines, at);
};

/** Reasons that are no deal-breaker of the user's; those are their own words. */
export const SKIP_GOAL = "@goal";
export const SKIP_SCAM = "@scam";
export const SKIP_AGE = "@age";

type Preferences = Pick<Settings, "boundaries" | "intent">;

/** The user's rule that skips this person; null likes them. */
export const whySkip = (
  text: string,
  { boundaries, intent }: Preferences,
): string | null => {
  // No setting changes this one.
  if (detectFlags(text).includes("underage")) return SKIP_AGE;
  const said = boundaries
    .map((b) => b.trim())
    .find((b) => b.length >= 3 && says(text, b));
  if (said) return said;
  if (CLASH[intent]?.test(lookingFor(text))) return SKIP_GOAL;
  return isMoneyScam(text) ? SKIP_SCAM : null;
};

/** Like or skip. What the profile does not say is never a reason to skip. */
export const decideCard = (text: string, prefs: Preferences) =>
  whySkip(text, prefs) === null ? "like" : "skip";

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

  const why = whySkip(profile, { boundaries, intent });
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
  await storage.setLikeState({
    status: "running",
    day: dayOf(),
    likes: today.likes + (choice === "like" ? 1 : 0),
    skips: today.skips + (choice === "skip" ? 1 : 0),
    why: why ? { ...today.why, [why]: (today.why[why] ?? 0) + 1 } : today.why,
    ...(choice === "like" ? { likedAt: Date.now() } : null),
  });
};
