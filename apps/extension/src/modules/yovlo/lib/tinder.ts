/**
 * Tinder DOM adapter. Selectors come from live recon (2026-11) and lean on
 * stable BEM-ish blocks + ARIA, never hashed utility classes. Read-only
 * except `sendIntoComposer` and the four keys under "Like for me".
 */

import { GIF, isGif } from "./gif";

/** The chat box: the textarea in the form that has a Send (submit) button.
 * Structure, not the English placeholder, so any Tinder language works. */
const findComposer = (doc: Document) =>
  [...doc.querySelectorAll<HTMLTextAreaElement>("form textarea")].find((t) =>
    t.closest("form")?.querySelector('button[type="submit"]'),
  ) ?? null;

export const isConversationPage = (url: string) =>
  /\/app\/messages\/[0-9a-fA-F]{24,}/.test(url);

/**
 * Tinder's own label, per UI language. English is from live recon (2026-11);
 * Arabic and Spanish are best-effort, not yet checked on a live page.
 */
const LOG_IN = ["Log in", "Iniciar sesión", "تسجيل الدخول"];

const clean = (text: string) => text.trim().replace(/\s+/g, " ").toLowerCase();

/** The whole line is one of the labels (any case). */
const isLabel = (labels: string[], text: string) =>
  labels.some((l) => l.toLowerCase() === clean(text));

/**
 * Tinder's logged-out landing page: outside /app (a signed-in user always
 * lands in /app/…) with a "Log in" control on screen. Read-only.
 */
export const isLoggedOutPage = (doc: Document, url = doc.location.href) =>
  !new URL(url).pathname.startsWith("/app") &&
  [...doc.querySelectorAll<HTMLElement>('button, a, [role="button"]')].some(
    (el) => isLabel(LOG_IN, el.textContent ?? ""),
  );

/**
 * Logged out (true), signed in (false: inside /app), or unknown (null: any
 * other page, e.g. /safety). Only a decisive page may update the flag.
 */
export const loggedOutState = (doc: Document, url = doc.location.href) =>
  isLoggedOutPage(doc, url)
    ? true
    : new URL(url).pathname.startsWith("/app")
      ? false
      : null;

/** The open thread's match name from the chat header nav. */
export const currentMatchName = (doc: Document) => {
  const nav = [
    ...doc.querySelectorAll(
      'nav[aria-label]:not([aria-label="Navigation Bar"])',
    ),
  ].at(-1);

  return nav?.getAttribute("aria-label")?.trim() ?? "";
};

/** Tinder's own words for it, in the languages YOVLO writes in. */
const WOMAN = /^(?:(?:trans )?woman|mujer(?: trans)?|امرأة|أنثى)$/i;
const MAN = /^(?:(?:trans )?man|hombre(?: trans)?|رجل|ذكر)$/i;

/**
 * From the match's profile beside the open chat. Only under their own name:
 * while Tinder switches chats, the profile can still be the last one's.
 */
export const genderOf = (doc: Document): "woman" | "man" | undefined => {
  const name = currentMatchName(doc);
  const profile = [...doc.querySelectorAll("aside")].find((aside) =>
    [...aside.querySelectorAll("h1")].some(
      (h1) => name && isNameLine(h1.textContent ?? "", name),
    ),
  );
  const facts = [...(profile?.querySelectorAll("li") ?? [])].map((li) =>
    (li.textContent ?? "").trim(),
  );
  const says = (rule: RegExp) => facts.some((fact) => rule.test(fact));
  // Both, or neither: not said.
  return says(WOMAN) === says(MAN) ? undefined : says(WOMAN) ? "woman" : "man";
};

/** "Sara 25": the name, then at most an age. */
const isNameLine = (line: string, name: string) =>
  line.trim().startsWith(name) &&
  !/\p{L}/u.test(line.trim().slice(name.length));

export const tinderMatchId = (url: string) =>
  url.match(/\/app\/messages\/([0-9a-fA-F]{24,})/)?.[1] ?? "";

/**
 * Extracts the visible thread of the open conversation, oldest first. A GIF
 * has no words, but as the latest message it says whose turn it is: only
 * those count, so saved chats without the older ones still line up.
 */
export const extractThread = (doc: Document) => {
  const articles = [
    // The list's label is translated ("Messages" only in English Tinder).
    ...doc.querySelectorAll('ol[aria-label] div[role="article"]'),
  ].slice(-100);

  const name = currentMatchName(doc);
  const messages = articles.flatMap((article) => {
    const content =
      article.querySelector("div.msg span.text")?.textContent?.trim() ||
      (article.querySelector("div.msg :is(img, video, audio)") ? GIF : "");

    if (!content) {
      return [];
    }

    // Not the hidden "You:": it is translated, and Youssef starts with it too.
    const marker = article.querySelector("strong.Hidden")?.textContent?.trim();
    const isTheirs =
      article.querySelector(
        '[class*="msgBackground--received"], .msg--received',
      ) !== null ||
      (name !== "" && [" ", ":"].some((end) => marker?.startsWith(name + end)));
    const role: "me" | "them" = isTheirs ? "them" : "me";
    const sentAt =
      article.querySelector("time[datetime]")?.getAttribute("datetime") ??
      undefined;

    return [{ role, content, sentAt }];
  });
  const lastText = messages.findLastIndex((m) => !isGif(m));
  return messages.filter((m, i) => i > lastText || !isGif(m));
};

export const isOwnProfilePage = (url: string) =>
  new URL(url).pathname.startsWith("/app/profile");

/** Section headings on tinder profiles (own page and match cards). */
const SECTION = new Set([
  "Looking for",
  "About me",
  "Essentials",
  "Basics",
  "Lifestyle",
  "Interests",
  "My anthem",
  "My top artists",
  "Going Out",
  "Edit Info",
  "People would describe me as…",
  "Message me if you also love…",
  "Life’s too short to…",
  // Arabic tinder UI (best-effort labels, not yet checked on a live page).
  "أبحث عن",
  "ابحث عن",
  "نبذة عني",
  "عني",
  "الاهتمامات",
  "اهتماماتي",
  "الأساسيات",
  "نمط الحياة",
]);

/** A heading in any UI language YOVLO reads (English first). */
const HEADINGS = {
  lookingFor: ["Looking for", "أبحث عن", "ابحث عن"],
  aboutMe: ["About me", "نبذة عني", "عني"],
  interests: ["Interests", "الاهتمامات", "اهتماماتي"],
};

const isBoundary = (line: string) =>
  SECTION.has(line) || /^View all|% complete\)$/.test(line);

/**
 * Parses a tinder profile from its visible text (main.innerText): the
 * first line is "Name" + age, sections follow their heading line.
 * English and Arabic tinder UI; other languages yield empty sections.
 */
export const parseProfileText = (text: string) => {
  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const section = (headings: string[]) => {
    const start = lines.findIndex((l) => headings.includes(l));
    if (start < 0) return [];
    const out: string[] = [];
    for (const line of lines.slice(start + 1)) {
      if (isBoundary(line)) break;
      out.push(line);
    }
    return out;
  };

  return {
    // Age after the name, in Western or Arabic-Indic digits.
    name: (lines[0] ?? "").replace(/\s*[\d٠-٩]+$/, ""),
    lookingFor:
      section(HEADINGS.lookingFor).find((l) => /\p{L}/u.test(l)) ?? "",
    bio: section(HEADINGS.aboutMe).join(" ").slice(0, 500),
    interests: section(HEADINGS.interests).slice(0, 12),
  };
};

/** Composer text, or null when no composer is on screen. */
export const composerValue = (doc: Document) =>
  findComposer(doc)?.value ?? null;

export const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Polls `test` every 100 ms for up to `ms`; true once it passes. */
export const waitFor = async (test: () => boolean, ms: number) => {
  for (let t = 0; t < ms; t += 100) {
    if (test()) return true;
    await wait(100);
  }
  return test();
};

/** sent: it shows in the thread. notSent: Tinder kept the text (never
 * submitted). unsure: submitted, not seen yet — never retyped blindly.
 * held: `mayClick` said no at the last moment; the text was taken back. */
export type SendResult = "sent" | "noComposer" | "notSent" | "unsure" | "held";

/**
 * Types text into tinder's composer (React-safe) and presses Send. Tinder
 * keeps Send disabled until React re-renders with the text, so wait for it
 * to enable before clicking (clicking at once silently did nothing). Only
 * the message showing in the thread counts as sent.
 * `mayClick` is asked right before the click (autopilot: tab still visible),
 * after `lastCheck`, a fresh read of what allows the send: nothing else is
 * awaited between that read and the click. A read that fails is a no.
 * `onClick` runs just before the click (autopilot: Cancel goes away).
 * Only called by sendTick (panel Send or autopilot).
 */
export const sendIntoComposer = async (
  doc: Document,
  text: string,
  mayClick: () => boolean = () => true,
  onClick?: () => void,
  lastCheck?: () => Promise<boolean>,
): Promise<SendResult> => {
  const composer = findComposer(doc);
  if (!composer) return "noComposer";

  // React tracks the value: go through the native setter, with the composer as `this`.
  Reflect.set(window.HTMLTextAreaElement.prototype, "value", text, composer);
  composer.dispatchEvent(new Event("input", { bubbles: true }));

  const button = composer
    .closest("form")
    ?.querySelector<HTMLButtonElement>('button[type="submit"]');
  if (!button) return "notSent";
  // Stop waiting as soon as mayClick says no: that text is taken back.
  await waitFor(() => !button.disabled || !mayClick(), 2000);
  const isAllowed = lastCheck ? await lastCheck().catch(() => false) : true;
  if (!isAllowed || !mayClick()) {
    // Take the text back, so the composer is empty for the next try —
    // unless the user edited it meanwhile: their words stay.
    if (composer.value === text) {
      Reflect.set(window.HTMLTextAreaElement.prototype, "value", "", composer);
      composer.dispatchEvent(new Event("input", { bubbles: true }));
    }
    return "held";
  }
  if (button.disabled) return "notSent";
  onClick?.();
  button.click();

  const landed = await waitFor(
    () =>
      extractThread(doc)
        .slice(-3)
        .some((m) => m.role === "me" && m.content === text),
    4000,
  );
  if (landed) return "sent";
  return composer.value === text ? "notSent" : "unsure";
};

export interface ListEntry {
  matchId: string;
  name: string;
  /** Last message as tinder's list shows it (chats only; new matches have none). */
  preview?: { role: "me" | "them"; content: string };
  /** The line says who wrote the preview; without it the role is a guess. */
  isSure?: boolean;
  /** Profile photo URL (the list renders it as a CSS background). */
  photo?: string;
}

/**
 * Every match + chat tinder's sidebar lists (recon 2026-11): new matches
 * are links labelled "Name. Start chat.", chats are labelled "Name" and
 * carry a preview line ending in "Name’s / Your last message was: …".
 */
export const readMatchList = (doc: Document): ListEntry[] =>
  [...doc.querySelectorAll<HTMLAnchorElement>('a[href^="/app/messages/"]')]
    .map((link) => {
      const matchId = tinderMatchId(link.href);
      const label = link.getAttribute("aria-label")?.trim() ?? "";
      const name = label.replace(/\. Start chat\.$/, "");
      const host = link.querySelector('[id^="link-description-"]');
      const photo =
        link
          .querySelector<HTMLElement>('[style*="background-image"]')
          ?.style.backgroundImage.match(/url\("?(https:[^")]+)/)?.[1] ??
        undefined;
      if (!matchId || !name || !host) return { matchId, name, photo };

      // Our own badge, and the titles of tinder's icons ("Verified!").
      const lines = host.cloneNode(true) as Element;
      lines
        .querySelectorAll("svg, [data-yovlo-badge]")
        .forEach((n) => n.remove());
      const text = [...lines.childNodes]
        .map((n) => n.textContent ?? "")
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
      const mine = text.lastIndexOf("Your last message was:");
      const theirs = text.lastIndexOf(`${name}’s last message was:`);
      const cut = Math.max(mine, theirs);
      // The description block starts with the name itself.
      const line = (cut > 0 ? text.slice(0, cut) : text).trim();
      const content = line.startsWith(name)
        ? line.slice(name.length).trim()
        : line;

      return {
        matchId,
        name,
        photo,
        ...(cut > 0 && { isSure: true }),
        preview: content
          ? {
              role: mine > theirs ? ("me" as const) : ("them" as const),
              content,
            }
          : undefined,
      };
    })
    .filter((e) => e.matchId && e.name);

// ── Like for me: Tinder's swipe stack (/app/recs). ──────────────────────

export const isRecsPage = (url: string) =>
  /^\/app\/recs(\/|$)/.test(new URL(url).pathname);

/**
 * A card's own controls, per UI language. English is from live recon
 * (2026-11); Arabic and Spanish are best-effort. A miss only means no likes.
 */
const CARD_CONTROLS = [
  "open profile",
  "abrir perfil",
  "فتح الملف الشخصي",
  "super like",
  "سوبر لايك",
];

const mainText = (doc: Document) =>
  doc.querySelector<HTMLElement>("main")?.innerText ?? "";

/** A profile is on the stack, with Tinder's own buttons. */
export const hasCard = (doc: Document) => {
  const text = doc.body.innerText.toLowerCase();
  return (
    CARD_CONTROLS.some((label) => text.includes(label)) &&
    // Card photos render as CSS backgrounds (2026-11), older builds used <img>.
    Boolean(doc.querySelector('main img, main [style*="background-image"]'))
  );
};

/** The card's words; its full profile once it is open. */
export const cardText = mainText;

/**
 * Open to its full profile: Tinder offers "Report <name>" at its end. Spanish
 * and Arabic are best-effort; a miss only means no likes.
 */
export const isCardOpen = (doc: Document) =>
  /^(?:report|reportar a|denunciar a|الإبلاغ عن) \S/im.test(mainText(doc));

/**
 * Tinder's "out of likes" upsell (free accounts). YOVLO reads it to stop; it
 * never taps anything in it.
 */
const OUT_OF_LIKES =
  /out of likes|you'?re out of|unlimited likes|get tinder (plus|gold|platinum)|sin likes|likes ilimitados|consigue tinder (plus|gold|platinum)|نفدت الإعجابات|إعجابات غير محدودة/i;

const popups = (doc: Document) => [
  ...doc.querySelectorAll<HTMLElement>('[role="dialog"], [aria-modal="true"]'),
];

export const likesGone = (doc: Document) =>
  popups(doc).some((d) => OUT_OF_LIKES.test(d.innerText));

/** Any popup (a match, an offer): it is the user's to close. */
export const hasPopup = (doc: Document) => popups(doc).length > 0;

/** A free account's likes come back after about 12 hours. */
export const LIKES_BACK_AFTER = 12 * 60 * 60_000;

/** Tinder's own shortcuts: ↑ opens the profile, ↓ closes it, → Like, ← Nope. */
const CARD_KEYS = {
  open: ["ArrowUp", 38],
  close: ["ArrowDown", 40],
  like: ["ArrowRight", 39],
  skip: ["ArrowLeft", 37],
} as const;

/** Tinder listens on body: events sent to document never reach it. */
export const pressCard = (doc: Document, action: keyof typeof CARD_KEYS) => {
  const [key, keyCode] = CARD_KEYS[action];
  for (const type of ["keydown", "keyup"] as const)
    doc.body.dispatchEvent(
      new KeyboardEvent(type, {
        key,
        code: key,
        keyCode,
        which: keyCode,
        bubbles: true,
        cancelable: true,
      }),
    );
};
