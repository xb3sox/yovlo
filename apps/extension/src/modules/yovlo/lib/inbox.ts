import {
  actionFor,
  autoTargets,
  autoText,
  autoTriedBefore,
  isNewMatch,
} from "./auto-draft";

import type { Move } from "./learn";
import type { Conversation, Settings } from "./storage";

const WEEK = 7 * 86_400_000;

/** A match from before this week that nobody wrote to: no reason to hurry. */
export const isOldMatch = (c: Conversation, now = Date.now()) =>
  isNewMatch(c) && !c.draft && now - c.updatedAt > WEEK;

interface InboxInput {
  /** What to do, best first (see `movesOf`). */
  moves: Move[];
  /** Sends nobody knows the end of. */
  toCheck: Conversation[];
  settings: Pick<Settings, "actions" | "autoTo">;
  /** Nothing holds automatic messages back right now. */
  canRun: boolean;
}

/**
 * Home: who needs an answer, each once. Quiet chats are only `next`, once
 * nobody waits; possible scams come last and are never `next`.
 */
export const inboxOf = (
  chats: Conversation[],
  { moves, toCheck, settings, canRun }: InboxInput,
  now = Date.now(),
) => {
  const { actions, autoTo } = settings;
  const isAuto = (c: Conversation) => {
    // A draft is Autopilot's only if it would send that very text.
    if (c.draft)
      return (
        canRun &&
        autoText(c, settings, false, false) !== null &&
        !autoTriedBefore(c, c.draft.text)
      );
    const action = actionFor(c);
    return (
      canRun &&
      action !== null &&
      actions[action] === "auto" &&
      !c.excluded &&
      autoTargets(c, autoTo)
    );
  };
  const due = moves.filter(({ conversation: c }) => !isOldMatch(c, now));
  const mine = due.filter(({ conversation }) => !isAuto(conversation));
  const waiting = [
    ...mine.filter((m) => m.kind !== "revive").map((m) => m.conversation),
    ...chats.filter(
      (c) => c.flags?.length && c.messages.at(-1)?.role === "them",
    ),
  ];
  const isOut = new Set(toCheck.map((c) => c.matchId));

  return {
    next: mine[0] ?? null,
    people: [...toCheck, ...waiting.filter((c) => !isOut.has(c.matchId))],
    /** A message that may be out is something to check, not to answer. */
    waiting: waiting.filter((c) => !isOut.has(c.matchId)).length,
  };
};
