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
 * The Chats screen: each person once, in the first group that fits. Possible
 * scams are never the next step.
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
  const auto = due.filter(({ conversation }) => isAuto(conversation));
  const [next = null, ...later] = mine;

  const seen = new Set<string>();
  const once = (list: Conversation[]) =>
    list.filter((c) => !seen.has(c.matchId) && seen.add(c.matchId));
  if (next) seen.add(next.conversation.matchId);
  const newestFirst = [...chats].sort((a, b) => b.updatedAt - a.updatedAt);

  return {
    next,
    scams: once(newestFirst.filter((c) => c.flags?.length)),
    yours: once([...toCheck, ...later.map((m) => m.conversation)]),
    auto: once(auto.map((m) => m.conversation)),
    rest: once(newestFirst),
    /** People who wait for the user; a chat that went quiet does not. */
    waiting: mine.filter((m) => m.kind !== "revive").length,
  };
};
