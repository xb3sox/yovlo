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
  const { next, people, waiting } = inboxOf(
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
    people: people.map((c) => c.matchId),
  };
};

describe("home", () => {
  it("lists who needs an answer once; a possible scam is last and never next", () => {
    expect(inbox(EVERYONE)).toEqual({
      next: "noa",
      waiting: 4,
      people: ["noa", "lina", "sam", "scam"],
    });
  });

  it("a scam you already answered does not wait for you", () => {
    const answered = {
      ...scam,
      messages: [...scam.messages, { role: "me" as const, content: "No." }],
    };
    expect(inbox([answered])).toMatchObject({ waiting: 0, people: [] });
  });

  it("a chat that went quiet is next, but nobody waits", () => {
    const at = (days: number) => new Date(NOW - days * DAY).toISOString();
    const quiet = chat("quiet", "me", {
      messages: [
        { role: "them", content: "Hey", sentAt: at(12) },
        { role: "them", content: "Good weekend?", sentAt: at(12) },
        { role: "me", content: "Great, yours?", sentAt: at(8) },
      ],
    });
    expect(quiet.triage?.category).toBe("stale");
    expect(inbox([quiet])).toEqual({ next: "quiet", waiting: 0, people: [] });
  });

  it("does not count a match nobody wrote to for a week", () => {
    expect(inbox([old])).toEqual({
      next: undefined,
      waiting: 0,
      people: [],
    });
  });

  it("a message that may be out comes first, and is not counted", () => {
    expect(inbox([omar, noa, lina], { toCheck: [omar] })).toMatchObject({
      next: "noa",
      waiting: 2,
      people: ["omar", "noa", "lina"],
    });
  });

  it("leaves to you only who Autopilot does not answer", () => {
    const settings = {
      actions: MODES.autopilot,
      autoTo: "replies",
    } as const;
    expect(inbox(EVERYONE, { settings })).toMatchObject({
      next: "sam",
      waiting: 2,
      people: ["sam", "scam"],
    });
    // Paused, or Tinder is closed: nobody else answers.
    expect(inbox(EVERYONE, { settings, canRun: false })).toMatchObject({
      waiting: 4,
      people: ["noa", "lina", "sam", "scam"],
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
        people: [],
      });
    });

    it.each([
      ["asks for a number", withDraft({ kind: "number" })],
      ["asks for Snapchat", withDraft({ kind: "snapchat" })],
      ["asks for Instagram", withDraft({ kind: "instagram" })],
      ["has a link", withDraft({ text: "Look: https://example.com" })],
      ["answers bad news", withDraft({ need: "comfort" })],
      ["was cancelled or tried", withDraft({}, { autoTried: [TEXT] })],
      ["was sent by hand", withDraft({}, { manual: [TEXT] })],
    ])("leaves it to you when the draft %s", (_, c) => {
      expect(inbox([c], { settings: auto })).toMatchObject({
        next: "noa",
        waiting: 1,
        people: ["noa"],
      });
    });
  });
});
