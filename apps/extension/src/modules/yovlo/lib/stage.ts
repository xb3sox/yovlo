import { dateReadiness, dateReady } from "./learn";
import { yourTurn } from "./your-turn";

import type { Conversation } from "./storage";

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
    "They barely know each other yet: find one thing in what they said that the user can share or react to, and stay on it.",
  warm: "They have a topic going: go one step deeper into it, or tie it to something they said earlier in this chat, so it builds up instead of starting over.",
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
      ? "They just answered the user's question, so ask nothing this time: no question mark. React, then say something of the user's own they will want to answer: a tease, a guess or an opinion."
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
  | "light";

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
  // Replies leave the plan to the user, so next to one there is no hint.
  if (c.date) return draft ? null : "time";
  if (!draft && dateReady(c, now)) return "askOut";
  return ({ start: "common", warm: "know", fading: "light" } as const)[
    stageOf(c, now)
  ];
};
