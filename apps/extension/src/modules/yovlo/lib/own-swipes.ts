import { needsDisclosure } from "./disclosure";
import { cardText, isCardOpen, isRecsPage, likesGone, waitFor } from "./tinder";

import type { AutomationState, Settings } from "./storage";

/** Tinder's shortcuts for a like (true) or a pass; Enter is a Super Like. */
const KEYS: ReadonlyMap<string, boolean> = new Map([
  ["ArrowRight", true],
  ["Enter", true],
  ["ArrowLeft", false],
]);
/** Its buttons, by their English names: a miss only means nothing is learned. */
const BUTTONS: ReadonlyMap<string, boolean> = new Map([
  ["like", true],
  ["super like", true],
  ["nope", false],
]);
/** A drag shorter than this is a tap or a look, never a swipe. */
const DRAG_PX = 60;
/** The card is gone by then, or it was no swipe. */
const LANDS_MS = 2000;

/** Who a card shows ("Lina29"), the same open or closed. Compared, never saved. */
const whoOn = (text: string) => {
  const lines = text
    .split("\n")
    .map((line) => line.replace(/[\s,]+/g, ""))
    .filter(Boolean);
  const at = lines.findIndex((line) => /\p{Nd}{2}$/u.test(line));
  const line = lines[at] ?? "";
  // A closed card has the age on a line of its own.
  return /\p{L}/u.test(line) ? line : (lines[at - 1] ?? "") + line;
};

/** The only time a swipe is read: "My type" picked, allowed here, not paused. */
export const learnsNow = (
  settings: Pick<Settings, "likeWho" | "disclosureAccepted">,
  { paused }: Pick<AutomationState, "paused">,
) => settings.likeWho === "myType" && !paused && !needsDisclosure(settings);

interface OwnSwipes {
  /** Asked before anything is read from the page. */
  isOn: () => boolean;
  /** A person did it, not a script: YOVLO's own key presses are not trusted. */
  isByHand?: (event: Event) => boolean;
  /** What the profile said, and whether they liked it. */
  onSwipe: (text: string, isLike: boolean) => void;
}

/**
 * Follows the user's own swipes on Tinder's stack, by key, button or drag. One
 * counts only when its card is really gone, so a card that snaps back, a look
 * at the next photo or an empty like never does. Returns how to stop.
 */
export const watchOwnSwipes = (
  doc: Document,
  { isOn, isByHand = (event) => event.isTrusted, onSwipe }: OwnSwipes,
) => {
  /** The profile they last had open: a closed card shows next to nothing. */
  let opened = "";
  /** The swipe whose card has not left yet. */
  let waiting: { who: string; isClear: boolean; isLike: boolean } | null = null;

  const swiped = async (isLike: boolean) => {
    const card = cardText(doc);
    const who = whoOn(card);
    if (!who) return;
    // Another try on the same card: which one moved it is not known.
    if (waiting?.who === who) {
      waiting.isClear &&= waiting.isLike === isLike;
      return;
    }
    const mine = { who, isClear: true, isLike };
    waiting = mine;
    // Only the person on top: someone later may share the name and age.
    if (whoOn(opened) !== who) opened = "";
    const text = opened || card;
    const isGone = await waitFor(() => whoOn(cardText(doc)) !== who, LANDS_MS);
    if (waiting === mine) waiting = null;
    if (
      isGone &&
      mine.isClear &&
      isOn() &&
      isRecsPage(doc.location.href) &&
      !likesGone(doc)
    )
      onSwipe(text, isLike);
  };

  /** Theirs, on the stack: also remembers the profile before a tap closes it. */
  const isTheirs = (event: Event) => {
    if (!isByHand(event) || !isOn() || !isRecsPage(doc.location.href))
      return false;
    if (isCardOpen(doc)) opened = cardText(doc);
    return true;
  };

  const onKey = (event: KeyboardEvent) => {
    const isLike = KEYS.get(event.key);
    if (
      !isTheirs(event) ||
      isLike === undefined ||
      event.repeat ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      isTyping(event.target)
    )
      return;
    void swiped(isLike);
  };
  const onClick = (event: MouseEvent) => {
    if (!isTheirs(event) || !(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLElement>("button");
    const label = button?.innerText.trim() || button?.ariaLabel || "";
    const isLike = BUTTONS.get(label.toLowerCase());
    if (isLike !== undefined) void swiped(isLike);
  };
  let from: { x: number; y: number } | null = null;
  const onDown = (event: MouseEvent) => {
    from = isTheirs(event) ? { x: event.clientX, y: event.clientY } : null;
  };
  const onUp = (event: MouseEvent) => {
    if (!from || !isTheirs(event)) return;
    const across = event.clientX - from.x;
    const down = event.clientY - from.y;
    from = null;
    if (Math.abs(across) >= DRAG_PX && Math.abs(across) > Math.abs(down))
      void swiped(across > 0);
  };

  // Capture: read before Tinder reacts and the next card is on top.
  const stop = new AbortController();
  const options = { capture: true, signal: stop.signal };
  doc.addEventListener("keydown", onKey, options);
  doc.addEventListener("click", onClick, options);
  doc.addEventListener("pointerdown", onDown, options);
  doc.addEventListener("pointerup", onUp, options);
  return () => stop.abort();
};

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || target.matches("input, textarea, select"));
