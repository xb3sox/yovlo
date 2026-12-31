import { dateReadiness, dateReady } from "./learn";
import { yourTurn } from "./your-turn";

import type { Conversation } from "./storage";

/**
 * What a reply can be for. The AI picks one before it writes: it reads a mood,
 * or a topic that is used up, far better than a list of words does.
 */
const NEED = {
  answer:
    "they ask something, tell something new, or the joke is still growing. Stay with it and take it one step further.",
  change:
    "this topic is used up. They say so, or the user has sent three or more messages in a row about it and gets friendly but short answers, with nothing asked back. React in two or three words, then turn to something else they told the user earlier in this chat, or to one small concrete thing that is easy to answer. Never ask about the old topic again.",
  comfort:
    "bad news or a hard day. One or two short lines about that exact thing, with at most one caring question. No jokes, no advice, and no new topic unless they ask for one.",
  space:
    "they say no, not yet, or that something is off limits. Accept it in a few plain words, and never ask why or bring it up again. Then answer whatever else they said, or add one light, easy thing.",
  sorry:
    "they are annoyed with the user, tired of being questioned (a joke about an interview is that too), or felt not listened to. Own it in a few words without explaining, then do better: what they asked for, or something fresh. If it was the questions, ask none at all this time; when they joked about them, joke along.",
  cheer:
    "good news. Be happy about that exact thing, and leave room for what they haven't told yet.",
  bye: "they are going now. Say it back warmly in one short line, with a small nod to this chat when it fits, and nothing for them to answer.",
} as const;

export type Need = keyof typeof NEED;

const NEEDS = Object.keys(NEED) as Need[];

/** Told to the AI, for it to choose from. */
export const NEED_GUIDE = `Decide what they need from this reply, then write only that:
${NEEDS.map((need) => `- ${need}: ${NEED[need]}`).join("\n")}
Read the whole chat for it: a funny story about something bad is still funny, and a mock goodbye is a joke. Comfort and space are never playful or flirty, whatever mood is set above, and sorry only when they joked first.`;

/** How the AI says which it chose, in its JSON answer: it counts first. */
export const NEED_KEY = `"topic", what the chat is about right now in two or three words, then how many of the user's messages in a row were about it; "need", the one word you decided on (${NEEDS.join(", ")})`;

export const readNeed = (raw: string): Need | undefined => {
  // A key of the JSON, or a line of its own, in bold or not.
  const word = /(?:^|[\n{,])[\s"'*]*need["'*]*\s*:[\s"'*]*([a-z]+)/i
    .exec(raw)?.[1]
    ?.toLowerCase();
  return NEEDS.find((need) => need === word);
};

/** A wrong word hurts here: the user reads it before it goes out. */
export const isTender = (need?: Need) =>
  need === "comfort" || need === "space" || need === "sorry";

/** How far an ordinary chat got. "ready" is an invitation: `dateReady`. */
export type Stage = "start" | "warm" | "fading";

/** Decided here, from the messages: no AI call is spent on it. */
export const stageOf = (c: Conversation, now = Date.now()): Stage => {
  const readiness = dateReadiness(c, now);
  return readiness === "tooEarly"
    ? "start"
    : readiness === "lowEnergy" || readiness === "oneSided"
      ? "fading"
      : "warm";
};

const AIM: Record<Stage, string> = {
  start:
    "They barely know each other yet: find one thing in what they said that the user can share or react to.",
  warm: "They know each other a little: tie the reply to something they said earlier in this chat when it fits, so it builds up instead of starting over.",
  fading:
    "Their answers are getting short: no more interviewing. One light line that goes back to something they enjoyed talking about earlier in this chat.",
};

const asks = (text: string) => /[?؟]/.test(text);

/**
 * They answered the user's question and asked nothing: one more question is an
 * interview. Counted here, since an AI told "not every time" asks every time.
 */
const isAnswered = ({ messages }: Conversation) => {
  const lastMine = messages.findLastIndex((m) => m.role === "me");
  const theirs = messages.slice(lastMine + 1);
  return (
    theirs.length > 0 &&
    asks(messages[lastMine]?.content ?? "") &&
    !theirs.some((m) => asks(m.content))
  );
};

/** Where this chat is, and what the next reply should do for it. */
export const aimOf = (c: Conversation, now = Date.now()) =>
  [
    AIM[stageOf(c, now)],
    isAnswered(c)
      ? "They just answered the user's question, so ask nothing this time unless you change the topic: no question mark. React, then say something of the user's own they will want to answer: a tease, a guess or an opinion."
      : "",
  ]
    .filter(Boolean)
    .join(" ");

/** What to do next in this chat, in a word or three (`chat.step`). */
export type NextStep =
  | "open"
  | "time"
  | "askOut"
  | "revive"
  | "common"
  | "know"
  | "light"
  | Exclude<Need, "answer">;

/**
 * The aim of the next reply, for the user to see: from the same rules the
 * draft follows, so the two never disagree. None while it is their match's
 * turn, or when the chat is not one to push.
 */
export const nextStep = (
  c: Conversation,
  now = Date.now(),
): NextStep | null => {
  if (c.flags?.length || yourTurn(c) || c.date?.stage === "confirmed")
    return null;
  if (!c.messages.length) return c.preview ? null : "open";
  if (c.triage?.category === "stale") return "revive";
  if (c.messages.at(-1)?.role !== "them") return null;
  const { draft } = c;
  // A waiting reply is about what it was written for, whatever the hour.
  if (draft?.kind) return draft.kind === "date" ? "askOut" : null;
  if (draft?.need && draft.need !== "answer") return draft.need;
  // Replies leave the plan to the user, so next to one there is no hint.
  if (c.date) return draft ? null : "time";
  if (!draft && dateReady(c, now)) return "askOut";
  return ({ start: "common", warm: "know", fading: "light" } as const)[
    stageOf(c, now)
  ];
};
