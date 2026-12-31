import { isGif } from "./gif";

import type {
  Conversation,
  Fact,
  Forgotten,
  Insight,
  Message,
} from "./storage";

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
  /^(?:not|no|nor|never|cant|cannot|dont|doesnt|didnt|isnt|arent|aint|wasnt|wont|havent|hasnt|hadnt|couldnt|wouldnt|shouldnt|without|hate|hates|dislike|اكره|[وف]?(?:ما|مو|مب|موب|مش|مهو|لا|لست|ليس|ماني|مني|بدون|بلا))$/;

/** Persian says so after them: "قهوه دوست ندارم". */
const NOT_AFTER = /^(?:ندارم|نداره|ندارد|نیستم|نیست|نمی.*)$/;

/** "No I love coffee" and "not yet I…" answer something else: "I" starts anew. */
const ANSWERS_NO = /^(?:no|not yet|لا)$/;
const STARTS_ANEW = /^(?:i|im|ive|ill|انا|اني|توني)$/;

/** After the words these go on: "I love coffee no sugar". */
const GOES_ON = /^(?:no|nor|[وف]?لا)$/;

/** And these make them about the user: "do you love hiking?" */
const YOU = /^(?:you|u|your|ur|انت|انتي|انتا)$/;

/** In a question, only what comes with one of these is about themselves. */
const ME =
  /^(?:i|im|ive|ill|id|my|me|we|our|انا|اني|توني|عندي|احب|ابي|ابغي|عايز|عايزه|بحب)$/;

interface Clause {
  start: number;
  isQuestion: boolean;
}

/** Its words in order, and where each clause starts. */
const wordsOf = (text: string) => {
  const words: string[] = [];
  const clauses: Clause[] = [];
  for (const clause of text.split(/(?<=[.,!?;:\n،؛؟…])/)) {
    clauses.push({ start: words.length, isQuestion: /[?؟]$/.test(clause) });
    words.push(...plain(clause).split(" ").filter(Boolean));
  }
  return { words, clauses };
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

/** They say it of themselves here, and don't ask or deny it. */
const claims = (text: string, quote: string[]) => {
  const { words, clauses } = wordsOf(text);
  const isAnew = STARTS_ANEW.test(quote[0] ?? "");
  return placesOf(words, quote).some((at) => {
    const last = at + quote.length;
    const start = clauses.findLast((c) => c.start <= at)?.start ?? 0;
    const next = clauses.find((c) => c.start >= last)?.start ?? words.length;
    const { isQuestion } = clauses.findLast((c) => c.start < last) ?? {};
    const before = words.slice(Math.max(start, at - 2), at);
    const after = words.slice(last, Math.min(next, last + 2));
    const isAnswer =
      isAnew &&
      at - before.length === start &&
      ANSWERS_NO.test(before.join(" "));
    return (
      (isAnswer || !before.some((word) => NOT.test(word))) &&
      !after.some(
        (word) =>
          NOT_AFTER.test(word) ||
          (!isAnew && NOT.test(word) && !GOES_ON.test(word)),
      ) &&
      !YOU.test(before.at(-1) ?? "") &&
      (!isQuestion || words.slice(start, last).some((w) => ME.test(w)))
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
 * Two ways to say one thing in the same notes. "I love coffee and hiking" is
 * two facts, though: each is about another word of it.
 */
const isTwice = (a: Fact, b: Fact) =>
  plain(a.text) === plain(b.text) ||
  (isSameQuote(a.quote, b.quote) &&
    topicOf(a).some((word) => topicOf(b).includes(word)));

/** Both quotes take words from the same place in one of their messages. */
const isOverlap = ({ messages }: Conversation, a: string, b: string) => {
  const [x, y] = [wordsOf(a).words, wordsOf(b).words];
  return messages.some((m) => {
    if (m.role !== "them") return false;
    const { words } = wordsOf(m.content);
    const theirs = placesOf(words, y);
    return placesOf(words, x).some((at) =>
      theirs.some((to) => at < to + y.length && to < at + x.length),
    );
  });
};

/**
 * What the user removed, however new notes word it: the same words of theirs
 * are enough, except for what stood beside it as another fact and was kept.
 */
const isRemoved = (c: Conversation, fact: Fact, gone: Forgotten) => {
  const isNamed = (text: string) => plain(text) === plain(fact.text);
  return (
    isNamed(gone.text) ||
    (!gone.kept?.some(isNamed) &&
      (isSameQuote(gone.quote, fact.quote) ||
        isOverlap(c, gone.quote, fact.quote)))
  );
};

/** Too common to tell what a line is about. */
const COMMON =
  /^(?:the|and|has|have|for|are|was|with|they|their|her|his|its|من|في|علي|عن|يوم|وقت)$/;

/** The words that carry a line, without the Arabic "the", "and" or "to". */
const keysOf = (line: string) =>
  wordsOf(line)
    .words.filter((w) => w.length > 2 && !COMMON.test(w))
    .map((w) => w.replace(/^[وف]?(?:ال|بال|كال|لل)(?=..)/, ""));

/** A line about them that brings up what the user removed. */
export const namesRemoved = (
  { forgotten = [] }: Conversation,
  line: string,
  quote: string,
) => {
  const keys = keysOf(line);
  return forgotten.some(
    (gone) =>
      line.includes(gone.text) ||
      isSameQuote(gone.quote, quote) ||
      keysOf(gone.text).some((key) => keys.includes(key)),
  );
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
      !c.forgotten?.some((gone) => isRemoved(c, fact, gone)) &&
      all.findIndex((other) => isTwice(other, fact)) === i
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
              !forgotten.some((gone) => isRemoved(c, fact, gone)),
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

/** A fact that is known again, first on the list. */
const withFact = (insight: Insight, { text, quote }: Fact): Insight =>
  insight.facts?.every((f) => f.text !== text)
    ? {
        ...insight,
        facts: [{ text, quote }, ...insight.facts],
        interests: [text, ...insight.interests],
      }
    : insight;

const isIn = (list: Forgotten[] | undefined, fact: Fact) =>
  Boolean(list?.some((f) => f.text === fact.text && f.quote === fact.quote));

/**
 * Saves notes that were written from `seen`. A fact removed meanwhile may be
 * in them: they count as older than that, so they are written again. One
 * brought back meanwhile is missing from them: it is put in.
 */
export const withNotes = (
  c: Conversation,
  insight: Insight,
  seen: Conversation,
): Conversation => {
  const removed = (c.forgotten ?? []).filter((f) => !isIn(seen.forgotten, f));
  const back = (seen.forgotten ?? []).filter((f) => !isIn(c.forgotten, f));
  return {
    ...c,
    insight: back.reduce(withFact, {
      ...insight,
      at: Math.min(insight.at, ...removed.map((f) => f.at - 1)),
    }),
  };
};

/** Tapped "Remove": never shown again, nor used for a reply. */
export const forgetFact = (
  c: Conversation,
  { text, quote }: Fact,
  at = Date.now(),
): Conversation => {
  // A save that is tried again never adds it twice.
  if (isIn(c.forgotten, { text, quote })) return c;
  const kept = provenFacts(c)
    .filter((f) => f.text !== text && isSameQuote(f.quote, quote))
    .map((f) => f.text);
  return {
    ...c,
    forgotten: [
      ...(c.forgotten ?? []),
      { text, quote, at, ...(kept.length && { kept }) },
    ].slice(-MAX_FORGOTTEN),
    // The waiting reply may be about it: the user's to judge, never
    // Autopilot's to send.
    draft: c.draft && { ...c.draft, why: undefined, cleared: undefined },
  };
};

/** Back on the screen, even when the notes were written again without it. */
export const undoForget = (c: Conversation, fact: Fact): Conversation => ({
  ...c,
  forgotten: c.forgotten?.filter((f) => !isIn([f], fact)),
  insight: c.insight && withFact(c.insight, fact),
});
