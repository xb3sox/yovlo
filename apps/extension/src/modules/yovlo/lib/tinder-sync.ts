import { withTriage } from "./analyze";
import { GIF, isGif } from "./gif";
import { activePlatform } from "./platforms";
import { storage } from "./storage";
import { heldAfter } from "./your-turn";

import type { ListEntry } from "./platforms";
import type { Conversation } from "./storage";

/** The site of the page this runs on (the default one off-site). */
const site = () => activePlatform(location.href);

/**
 * Syncs the open tinder thread into local storage: merges new messages,
 * recomputes flags + triage, and drops a draft that new messages made
 * stale. Returns how many messages were new.
 */
export const syncOpenThread = async (doc: Document, url: string) => {
  const matchId = site().matchId(url);
  const name = site().currentMatchName(doc);

  if (!matchId || !name) {
    return null;
  }

  const existing = (await storage.getConversations()).find(
    (c) => c.matchId === matchId,
  );

  // SPA navigation: URL already points at the new thread but the DOM still
  // shows the old one — never merge one person's messages into another's.
  if (existing && existing.name !== name) {
    return null;
  }

  const visible = site().extractThread(doc);
  if (visible.length) threadRead = { matchId, at: Date.now() };
  const gender = site().genderOf(doc) ?? existing?.gender;
  const identity = {
    platform: site().id,
    matchId,
    name,
    ...(gender && { gender }),
  };
  const preview = mergeThread(existing, identity, visible);
  const imported = preview.messages.length - (existing?.messages.length ?? 0);

  if (
    existing &&
    imported === 0 &&
    fromList(existing.messages) === fromList(preview.messages) &&
    sameEnd(existing.messages, preview.messages) &&
    existing.triage?.category === preview.triage?.category &&
    existing.gender === gender
  ) {
    return { matchId, name, imported }; // nothing changed — skip the write
  }

  // Merge again on a fresh read so concurrent draft/insight writes survive.
  await storage.upsertConversation(matchId, (fresh) =>
    mergeThread(fresh, identity, visible),
  );

  return { matchId, name, imported };
};

/** Pure merge: appends unseen messages, keeps insight, invalidates stale drafts. */
export const mergeThread = (
  existing: Conversation | undefined,
  identity: Pick<Conversation, "platform" | "matchId" | "name" | "gender">,
  visible: Conversation["messages"],
  now = Date.now(),
): Conversation => {
  const before = existing?.messages ?? [];
  const read = before.filter((m) => !m.fromList);
  // Only the latest GIFs are kept: a text after one takes its place.
  const text = mergeMessages(read.filter(isText), visible.filter(isText));
  const gifs = visible.filter(isGif);
  // What the list said stays while the thread, which may still be loading,
  // has not got that far. Older lines it never showed go.
  const known = read.filter(isText);
  const older = Math.max(0, indexOfRun(text, known));
  const news = [
    ...text.slice(older + known.length),
    ...gifs.slice(read.filter(isGif).length),
  ];
  const listed = before.filter((m) => m.fromList);
  const shown = listed.findLastIndex((m) => news.some((n) => isLine(n, m)));
  const waiting = news.length && shown < 0 ? [] : listed.slice(shown + 1);
  const messages = visible.length ? [...text, ...gifs, ...waiting] : before;
  const changed =
    messages.length !== before.length ||
    messages.some((m, i) => !same(m, before[i]!));

  return withTriage(
    {
      ...existing,
      ...identity,
      messages,
      held: existing && heldAfter(existing, messages),
      // The real thread replaces the list preview (kept for text-less threads, e.g. GIFs only).
      preview: messages.length ? undefined : existing?.preview,
      // The chat moved on: the same words in the list may be new ones now.
      listed: sameEnd(messages, before) ? existing?.listed : undefined,
      updatedAt: changed ? now : (existing?.updatedAt ?? now),
      // Counted from the first message: older ones, now loaded, move it.
      offeredAt: existing?.offeredAt && existing.offeredAt + older,
      // A draft was written for the old thread — new messages make it wrong.
      draft: changed ? undefined : existing?.draft,
      // They answered: a new quiet spell may get its own follow-up.
      followedUp:
        changed && messages.at(-1)?.role === "them"
          ? undefined
          : existing?.followedUp,
    },
    now,
  );
};

type Messages = Conversation["messages"];

const fromList = (messages: Messages) =>
  messages.filter((m) => m.fromList).length;

const same = (a: Messages[number], b: Messages[number]) =>
  a.role === b.role && a.content === b.content;

const isText = (m: Messages[number]) => !isGif(m);

/** Both end with the same message (or are both empty). */
const sameEnd = (a: Messages, b: Messages) => {
  const [x, y] = [a.at(-1), b.at(-1)];
  return x && y ? same(x, y) : x === y;
};

/** Index where `needle` occurs contiguously in `hay`, or -1. */
const indexOfRun = (hay: Messages, needle: Messages) => {
  for (let i = 0; i + needle.length <= hay.length; i++) {
    if (needle.every((m, j) => same(m, hay[i + j]!))) return i;
  }
  return -1;
};

/**
 * Stitches the visible window onto the stored thread by overlap, so a
 * repeated message ("haha" twice) is kept, not deduped away.
 */
export const mergeMessages = (
  stored: Messages,
  visible: Messages,
): Messages => {
  if (visible.length === 0 || indexOfRun(stored, visible) >= 0) return stored;
  if (indexOfRun(visible, stored) >= 0) return visible; // scrolled up: superset

  // Window ends inside the stored head (scrolled to the top): prepend older ones.
  for (let k = Math.min(stored.length, visible.length) - 1; k > 0; k--) {
    if (
      stored
        .slice(0, k)
        .every((m, j) => same(m, visible[visible.length - k + j]!))
    ) {
      return [...visible.slice(0, visible.length - k), ...stored];
    }
  }

  for (let k = Math.min(stored.length, visible.length) - 1; k > 0; k--) {
    if (
      visible
        .slice(0, k)
        .every((m, j) => same(m, stored[stored.length - k + j]!))
    ) {
      return [...stored, ...visible.slice(k)];
    }
  }

  return [...stored, ...visible];
};

/** Letters and digits only: the list and the thread draw the rest differently. */
const bare = (text: string) =>
  text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** The list's line is this message, also when Tinder cuts a long one. */
const isLine = (m: Messages[number], line: Messages[number]) => {
  if (m.role !== line.role) return false;
  const [a, b] = [bare(m.content), bare(line.content)];
  if (!a || !b) return m.content.trim() === line.content;
  return a === b || (b.length >= 20 && a.startsWith(b));
};

/**
 * An opened chat gets a new message from the list too, so it shows without
 * opening the chat in Tinder. Same object back when the line is not news.
 */
const addListed = (
  c: Conversation,
  { name, preview, isSure }: ListEntry,
  open: OpenChat | null,
  now: number,
): Conversation => {
  if (!preview || !isSure) return c;
  const isGifLine = [`${name} sent a GIF`, "You sent a GIF"].includes(
    preview.content,
  );
  const listed = isGifLine ? { ...preview, content: GIF } : preview;
  // The open thread had its time and never showed it (a reaction, say).
  if (open?.isSettled && fromList(c.messages)) {
    const messages = c.messages.filter((m) => !m.fromList);
    return withTriage(
      {
        ...c,
        listed,
        messages,
        held: heldAfter(c, messages),
        draft: undefined,
      },
      now,
    );
  }
  if (c.listed && same(c.listed, listed)) return c;
  const known = { ...c, listed };
  const last = c.messages.at(-1);
  // Loosely the last message, unless the line before was already that one:
  // "Yes?" after "Yes!" is news.
  if (
    last &&
    isLine(last, listed) &&
    (same(last, listed) || !(c.listed && isLine(last, c.listed)))
  )
    return known;
  // The open thread is read from its own page, and gets a while to show it.
  // What the line holds is saved now: the thread may never show it.
  if (open) {
    const base = open.isSettled ? known : c;
    const held = heldAfter({ messages: [listed], held: c.held }, []);
    return c.messages.some((m) => isLine(m, listed)) ||
      held?.length === c.held?.length
      ? base
      : withTriage({ ...base, held }, now);
  }
  const messages = [
    ...c.messages.filter(isText),
    { ...listed, fromList: true as const },
  ];
  return withTriage(
    {
      ...known,
      held: heldAfter(c, messages),
      messages,
      updatedAt: now,
      // Written for the chat as it was.
      draft: undefined,
      followedUp: listed.role === "them" ? undefined : c.followedUp,
    },
    now,
  );
};

interface OpenChat {
  matchId: string;
  /** Its thread was read long enough to have shown what the list says. */
  isSettled: boolean;
}

const SETTLE_MS = 10_000;
/** A few sync ticks. */
const READ_FRESH_MS = 5000;
/** The thread last read from the page: its messages were there, under its name. */
let threadRead = { matchId: "", at: 0 };
/** The open chat's line in the list, and since when it says that. */
let openLine = { key: "", since: 0 };

const openChatNow = (entries: ListEntry[], now: number): OpenChat | null => {
  const matchId = site().matchId(location.href);
  if (!matchId) {
    openLine = { key: "", since: 0 };
    return null;
  }
  const line = entries.find((e) => e.matchId === matchId)?.preview?.content;
  const key = `${matchId} ${line ?? ""}`;
  // Not read (it is loading, or failed to): its time has not started.
  const isRead =
    threadRead.matchId === matchId && now - threadRead.at < READ_FRESH_MS;
  if (openLine.key !== key || !isRead) openLine = { key, since: now };
  return { matchId, isSettled: now - openLine.since >= SETTLE_MS };
};

/**
 * Mirrors tinder's sidebar list: unknown matches/chats become stubs (name +
 * last-message preview) so Matches and Chats are complete before any chat
 * is opened. An opened thread owns its messages and gets only new ones here.
 */
export const syncMatchList = async (doc: Document, now = Date.now()) => {
  const entries = site().readMatchList(doc);
  if (!entries.length) return;

  const open = openChatNow(entries, now);
  await storage.updateConversations((stored) =>
    mergeList(stored, entries, now, open),
  );
};

/** Pure: same array back when nothing changed (no write). */
export const mergeList = (
  stored: Conversation[],
  entries: ListEntry[],
  now = Date.now(),
  /** The chat Tinder shows right now. */
  open: OpenChat | null = null,
): Conversation[] => {
  const byId = new Map(stored.map((c) => [c.matchId, c]));
  let changed = false;

  for (const e of entries) {
    const c = byId.get(e.matchId);
    const photo = e.photo ?? c?.photo;
    if (c?.messages.length) {
      const next = addListed(
        c,
        e,
        open?.matchId === e.matchId ? open : null,
        now,
      );
      if (next !== c || c.photo !== photo) {
        changed = true;
        byId.set(e.matchId, { ...next, photo });
      }
      continue;
    }
    // Saved with the line, while its author is known. An unsure one counts
    // only as long as it shows (`preview`).
    const line = e.preview && e.isSure ? [e.preview] : [];
    const held = heldAfter(
      { messages: line, held: c && heldAfter(c, line) },
      [],
    );
    if (
      c &&
      c.preview?.content === e.preview?.content &&
      c.photo === photo &&
      c.held?.length === held?.length
    )
      continue;
    changed = true;
    byId.set(
      e.matchId,
      withTriage(
        {
          ...c,
          matchId: e.matchId,
          name: e.name,
          messages: [],
          held,
          preview: e.preview,
          photo,
          updatedAt: c && !e.preview ? c.updatedAt : now,
        },
        now,
      ),
    );
  }

  return changed ? [...byId.values()] : stored;
};
