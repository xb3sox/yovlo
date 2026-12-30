import { isGif } from "./gif";

import type { Conversation, Fact, Insight, Message } from "./storage";

/** Shown at once: what helps with the next reply, not a file on them. */
export const MAX_FACTS = 3;

/** A match rarely has more to remove; the oldest go. */
const MAX_FORGOTTEN = 20;

/** Agreeing or laughing proves nothing about anyone. */
const FILLER =
  /^(?:(?:ha|he|lo+l|ه|خ)+h?|yes|yeah+|yep|sure|okay|cool|nice|thanks|same|exactly|maybe|اكيد|تمام|طيب|شكرا|صح|ايوه|يمكن)$/;

/** Letters and digits only, one spelling of the Arabic ones. */
const plain = (text: string) =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640'’]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** Arabic joins "and" to the word after it: وأحب is still "I love". */
const JOINED = ["", "و", "ف"];

/** Before the words, these turn them around: "I don't like coffee". */
const NOT =
  /^(?:not|no|never|cant|cannot|dont|doesnt|didnt|isnt|arent|wasnt|wont|without|ما|مو|مب|موب|مش|مهو|لا|لست|ليس|ماني|مني|بدون|بلا)$/;

/** And these make them about the user: "do you love hiking?" */
const YOU = /^(?:you|u|your|ur|انت|انتي|انتا)$/;

/** Its words in order, and where each clause starts. */
const wordsOf = (text: string) => {
  const words: string[] = [];
  const starts: number[] = [];
  for (const clause of text.split(/[.,!?;:\n،؛؟…]+/)) {
    starts.push(words.length);
    words.push(...plain(clause).split(" ").filter(Boolean));
  }
  return { words, starts };
};

/** Where these words are in the text, one after the other. */
const placesOf = (whole: string[], part: string[]) =>
  part.length
    ? whole.flatMap((_, at) =>
        part.every((word, i) =>
          i
            ? whole[at + i] === word
            : JOINED.some((and) => whole[at] === and + word),
        )
          ? [at]
          : [],
      )
    : [];

/** They say it of themselves here, and don't deny it. */
const claims = (text: string, quote: string[]) => {
  const { words, starts } = wordsOf(text);
  return placesOf(words, quote).some((at) => {
    const clause = starts.findLast((start) => start <= at) ?? 0;
    const before = words.slice(Math.max(clause, at - 2), at);
    return (
      !before.some((word) => NOT.test(word)) && !YOU.test(before.at(-1) ?? "")
    );
  });
};

/** Their latest message with these very words, if they ever wrote them. */
export const saidIn = (
  { messages }: Pick<Conversation, "messages">,
  quote: string,
): Message | undefined => {
  const words = plain(quote);
  if (words.length < 4 || FILLER.test(words)) return undefined;
  const { words: said } = wordsOf(quote);
  return messages.findLast(
    (m) => m.role === "them" && !isGif(m) && claims(m.content, said),
  );
};

/** One quote is in the other. */
export const isSameQuote = (a: string, b: string) => {
  const [x, y] = [wordsOf(a).words, wordsOf(b).words];
  return placesOf(x, y).length > 0 || placesOf(y, x).length > 0;
};

/** The words of a fact that are in its quote: what it is about. */
const topicOf = ({ text, quote }: Fact) => {
  const { words } = wordsOf(quote);
  return wordsOf(text).words.filter((w) => w.length > 2 && words.includes(w));
};

/**
 * The same fact, even when the notes now word it differently. "I love coffee
 * and hiking" is two, though: each is about another word of it.
 */
const isSame = (a: Fact, b: Fact) => {
  if (plain(a.text) === plain(b.text)) return true;
  if (!isSameQuote(a.quote, b.quote)) return false;
  const [x, y] = [topicOf(a), topicOf(b)];
  return !x.length || !y.length || x.some((word) => y.includes(word));
};

export interface ShownFact extends Fact {
  /** Where they said it. */
  message: Message;
}

/** Everything known about them that is written in the chat, and not removed. */
const provenFacts = (c: Conversation): ShownFact[] =>
  (c.insight?.facts ?? []).flatMap((fact, i, all) => {
    const message = saidIn(c, fact.quote);
    return message &&
      !c.forgotten?.some((gone) => isSame(gone, fact)) &&
      all.findIndex((other) => isSame(other, fact)) === i
      ? [{ ...fact, message }]
      : [];
  });

/** What the chat screen shows. Nothing is better than a guess. */
export const factsOf = (c: Conversation): ShownFact[] =>
  c.flags?.length ? [] : provenFacts(c).slice(0, MAX_FACTS);

/** The user removed something after these notes were written. */
export const hasStaleNotes = ({ insight, forgotten }: Conversation) =>
  insight !== undefined && Boolean(forgotten?.some((f) => f.at > insight.at));

/** The notes as the AI may use them: without what the user said is wrong. */
export const knownOf = (c: Conversation) => {
  const { insight, forgotten = [] } = c;
  // Free text may repeat what was removed, so it waits for new notes.
  const isStale = hasStaleNotes(c);
  return {
    summary: isStale ? "" : (insight?.summary ?? ""),
    dateIdeas: isStale ? [] : (insight?.dateIdeas ?? []),
    interests: insight?.facts
      ? insight.interests.filter((interest) =>
          insight.facts?.every(
            (fact) =>
              fact.text !== interest ||
              !forgotten.some((gone) => isSame(gone, fact)),
          ),
        )
      : (insight?.interests ?? []),
    wrong: forgotten.map((f) => f.text),
  };
};

/** Nothing was removed, or brought back, between these two looks at a chat. */
export const isSameMemory = (
  a: Pick<Conversation, "forgotten"> | undefined,
  b: Pick<Conversation, "forgotten">,
) => JSON.stringify(a?.forgotten ?? []) === JSON.stringify(b.forgotten ?? []);

/**
 * Saves notes that were written from `seen`. What the user removed meanwhile
 * may be in them: they count as older than that, so they are written again.
 */
export const withNotes = (
  c: Conversation,
  insight: Insight,
  seen: Conversation,
): Conversation => {
  const at = Math.max(0, ...(c.forgotten ?? []).map((f) => f.at));
  return {
    ...c,
    insight: isSameMemory(c, seen)
      ? insight
      : { ...insight, at: Math.min(insight.at, at - 1) },
  };
};

/** Tapped "Remove": never shown again, nor used for a reply. */
export const forgetFact = (
  c: Conversation,
  { text, quote }: Fact,
  at = Date.now(),
): Conversation =>
  // A save that is tried again never adds it twice.
  c.forgotten?.some((f) => f.text === text && f.quote === quote)
    ? c
    : {
        ...c,
        forgotten: [...(c.forgotten ?? []), { text, quote, at }].slice(
          -MAX_FORGOTTEN,
        ),
        // The waiting reply may be about it. One Autopilot could send is
        // written again; any other is the user's to judge.
        draft:
          c.draft?.cleared === undefined
            ? c.draft && { ...c.draft, why: undefined }
            : undefined,
      };

/** Back on the screen, even when the notes were written again without it. */
export const undoForget = (
  c: Conversation,
  { text, quote }: Fact,
): Conversation => {
  const { insight } = c;
  const isGone = insight?.facts?.every((f) => f.text !== text);
  return {
    ...c,
    forgotten: c.forgotten?.filter((f) => f.text !== text || f.quote !== quote),
    insight:
      insight && isGone
        ? {
            ...insight,
            facts: [{ text, quote }, ...(insight.facts ?? [])],
            interests: [text, ...insight.interests],
          }
        : insight,
  };
};
