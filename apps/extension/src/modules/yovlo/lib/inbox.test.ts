import { describe, expect, it } from "vitest";

import { withTriage } from "./analyze";
import { inboxOf } from "./inbox";
import { nextMoves } from "./learn";
import { clearedKey } from "./meetup";
import { MODES } from "./storage";

import type { Conversation, Settings } from "./storage";

const NOW = new Date(2026, 11, 24, 10, 0).getTime();
const DAY = 86_400_000;

const chat = (
  matchId: string,
  last: "me" | "them" | null,
  more: Partial<Conversation> = {},
): Conversation =>
  withTriage(
    {
      matchId,
      name: matchId,
      messages: last
        ? [
            {
              role: last,
              content: "Lazy one, lots of coffee",
              sentAt: new Date(NOW - 60_000).toISOString(),
            },
          ]
        : [],
      updatedAt: NOW - 60_000,
      ...more,
    },
    NOW,
  );

const noa = chat("noa", "them");
const lina = chat("lina", "them");
const omar = chat("omar", "me");
const sam = chat("sam", null);
const old = chat("old", null, { updatedAt: NOW - 8 * DAY });
const scam = chat("scam", "them", {
  messages: [
    { role: "them", content: "Add me on WhatsApp +1 555 010 2030, crypto" },
  ],
});
const EVERYONE = [noa, lina, omar, sam, old, scam];

const inbox = (
  chats: Conversation[],
  more: Partial<Parameters<typeof inboxOf>[1]> = {},
) => {
  const settings: Pick<Settings, "actions" | "autoTo"> = {
    actions: MODES.copilot,
    autoTo: "both",
  };
  const { next, waiting, ...groups } = inboxOf(
    chats,
    {
      moves: nextMoves(chats, chats.length),
      toCheck: [],
      settings,
      canRun: true,
      ...more,
    },
    NOW,
  );
  return {
    next: next?.conversation.matchId,
    waiting,
    ...Object.fromEntries(
      Object.entries(groups).map(([k, list]) => [
        k,
        list.map((c) => c.matchId),
      ]),
    ),
  };
};

describe("the Chats screen", () => {
  it("lists each person once, and a possible scam is never next", () => {
    expect(inbox(EVERYONE)).toEqual({
      next: "noa",
      waiting: 3,
      scams: ["scam"],
      yours: ["lina", "sam"],
      auto: [],
      rest: ["omar", "old"],
    });
  });

  it("does not count a match nobody wrote to for a week", () => {
    expect(inbox([old])).toMatchObject({ waiting: 0, rest: ["old"] });
  });

  it("a message that may be out comes first, and is not counted", () => {
    expect(inbox([omar, noa, lina], { toCheck: [omar] })).toMatchObject({
      next: "noa",
      waiting: 2,
      yours: ["omar", "lina"],
    });
  });

  it("leaves to you only who Autopilot does not answer", () => {
    const settings = {
      actions: MODES.autopilot,
      autoTo: "replies",
    } as const;
    expect(inbox(EVERYONE, { settings })).toMatchObject({
      next: "sam",
      waiting: 1,
      auto: ["noa", "lina"],
    });
    // Paused, or Tinder is closed: nobody else answers.
    expect(inbox(EVERYONE, { settings, canRun: false })).toMatchObject({
      waiting: 3,
      auto: [],
    });
  });

  describe("with a draft, Autopilot has only what it would send", () => {
    const TEXT = "Which roast do you like best?";
    const auto = { actions: MODES.autopilot, autoTo: "both" } as const;
    const withDraft = (
      draft: Partial<NonNullable<Conversation["draft"]>> = {},
      more: Partial<Conversation> = {},
    ) => {
      const text = draft.text ?? TEXT;
      return chat("noa", "them", {
        ...more,
        draft: {
          text,
          at: 1,
          cleared: clearedKey(noa, text),
          ...draft,
        },
      });
    };

    it("keeps an ordinary reply with Autopilot", () => {
      expect(inbox([withDraft()], { settings: auto })).toMatchObject({
        waiting: 0,
        auto: ["noa"],
      });
    });

    it.each([
      ["asks for a number", withDraft({ kind: "number" })],
      ["asks for Snapchat", withDraft({ kind: "snapchat" })],
      ["asks for Instagram", withDraft({ kind: "instagram" })],
      ["has a link", withDraft({ text: "Look: https://example.com" })],
      ["was cancelled or tried", withDraft({}, { autoTried: [TEXT] })],
      ["was sent by hand", withDraft({}, { manual: [TEXT] })],
    ])("leaves it to you when the draft %s", (_, c) => {
      expect(inbox([c], { settings: auto })).toMatchObject({
        next: "noa",
        waiting: 1,
        auto: [],
      });
    });
  });
});
