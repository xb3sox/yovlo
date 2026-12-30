import { isGif } from "./gif";

import type { Conversation, Fact, Message } from "./storage";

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

const holds = (whole: string, part: string) =>
  JOINED.some((and) => ` ${whole} `.includes(` ${and}${part} `));

/** Their latest message with these very words, if they ever wrote them. */
export const saidIn = (
  { messages }: Pick<Conversation, "messages">,
  quote: string,
): Message | undefined => {
  const words = plain(quote);
  if (words.length < 4 || FILLER.test(words)) return undefined;
  return messages.findLast(
    (m) => m.role === "them" && !isGif(m) && holds(plain(m.content), words),
  );
};

/** The same fact, even when the notes now word it differently. */
const isSame = (a: Fact, b: Fact) => {
  const [x, y] = [plain(a.quote), plain(b.quote)];
  return plain(a.text) === plain(b.text) || holds(x, y) || holds(y, x);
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

/** Tapped "Remove": never shown again, nor used for a reply. */
export const forgetFact = (
  c: Conversation,
  { text, quote }: Fact,
  at = Date.now(),
): Conversation => ({
  ...c,
  forgotten: [...(c.forgotten ?? []), { text, quote, at }].slice(
    -MAX_FORGOTTEN,
  ),
  // The waiting reply may be about it: the user's to send, not Autopilot's.
  draft: c.draft && { ...c.draft, why: undefined, cleared: undefined },
});

export const undoForget = (c: Conversation, text: string): Conversation => ({
  ...c,
  forgotten: c.forgotten?.filter((f) => f.text !== text),
});
