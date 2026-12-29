import { dateReadiness } from "./learn";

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

/** Two questions in a row already: a third one is an interview. */
const askedTwice = ({ messages }: Conversation) => {
  const mine = messages.filter((m) => m.role === "me").slice(-2);
  return mine.length === 2 && mine.every((m) => asks(m.content));
};

/** Where this chat is, and what the next reply should do for it. */
export const aimOf = (c: Conversation, now = Date.now()) =>
  [
    AIM[stageOf(c, now)],
    askedTwice(c)
      ? "The user's last two messages were questions: don't ask one now, say something they will want to answer."
      : "",
  ]
    .filter(Boolean)
    .join(" ");
