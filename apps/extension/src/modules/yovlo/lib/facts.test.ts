import { describe, expect, it } from "vitest";

import {
  MAX_FACTS,
  factsOf,
  forgetFact,
  knownOf,
  saidIn,
  undoForget,
} from "./facts";

import type { Conversation } from "./storage";

const chat = (over: Partial<Conversation> = {}): Conversation => ({
  matchId: "m1",
  name: "Lea",
  updatedAt: 0,
  messages: [
    { role: "them", content: "Hey! I just moved here, still finding my way" },
    { role: "me", content: "I love sushi, welcome!" },
    {
      role: "them",
      content: "Thanks :) I'm free on Saturday. And I LOVE coffee",
    },
  ],
  insight: {
    summary: "New in town and loves coffee.",
    interests: ["Loves coffee", "New in town"],
    vibe: "warm",
    dateIdeas: ["A coffee walk"],
    redFlags: [],
    facts: [
      { text: "Loves coffee", quote: "i love coffee" },
      { text: "Free Saturday", quote: "free on saturday" },
      { text: "New in town", quote: "just moved here" },
    ],
    at: 100,
  },
  ...over,
});

const withFacts = (facts: { text: string; quote: string }[]) =>
  chat({ insight: { ...chat().insight!, facts } });

describe("saidIn", () => {
  it("finds the message whatever the case and punctuation", () => {
    expect(saidIn(chat(), "I love coffee!")?.content).toContain("Saturday");
  });

  it("reads Arabic whatever the spelling and marks", () => {
    const c = chat({
      messages: [{ role: "them", content: "أنا أُحبّ القهوة كثيرًا" }],
    });
    expect(saidIn(c, "احب القهوه")).toBeDefined();
  });

  it("knows an Arabic word with its and", () => {
    const c = chat({
      messages: [{ role: "them", content: "فاضية السبت، وأحب القهوة" }],
    });
    expect(saidIn(c, "أحب القهوة")).toBeDefined();
    expect(saidIn(c, "حب القهوة")).toBeUndefined();
  });

  it.each([
    ["the user's own words", "I love sushi"],
    ["words nobody wrote", "I love tea"],
    ["part of a word", "ree on satur"],
    ["nothing", ""],
    ["too little to prove anything", "I"],
  ])("never accepts %s", (_, quote) => {
    expect(saidIn(chat(), quote)).toBeUndefined();
  });

  it.each(["haha", "yeah", "okay", "ههههه", "اكيد"])(
    "never takes %s as proof",
    (content) => {
      const c = chat({ messages: [{ role: "them", content }] });
      expect(saidIn(c, content)).toBeUndefined();
    },
  );

  it("never takes a GIF as proof", () => {
    const c = chat({ messages: [{ role: "them", content: "[GIF]" }] });
    expect(saidIn(c, "[GIF]")).toBeUndefined();
  });
});

describe("factsOf", () => {
  it("shows each fact with the message it came from", () => {
    expect(factsOf(chat()).map((f) => [f.text, f.message.content])).toEqual([
      ["Loves coffee", chat().messages[2]!.content],
      ["Free Saturday", chat().messages[2]!.content],
      ["New in town", chat().messages[0]!.content],
    ]);
  });

  it("hides what isn't in the chat", () => {
    const c = withFacts([
      { text: "Has a dog", quote: "my dog is cute" },
      { text: "Loves sushi", quote: "i love sushi" },
    ]);
    expect(factsOf(c)).toEqual([]);
  });

  it("shows a few at most, each once", () => {
    const c = withFacts([
      ...chat().insight!.facts!,
      { text: "loves coffee", quote: "love coffee" },
      { text: "Finding their way", quote: "finding my way" },
    ]);
    expect(factsOf(c)).toHaveLength(MAX_FACTS);
    expect(new Set(factsOf(c).map((f) => f.text)).size).toBe(MAX_FACTS);
  });

  it("shows nothing for a flagged chat, or notes from before facts", () => {
    expect(factsOf(chat({ flags: ["phone"] }))).toEqual([]);
    const { facts: _, ...old } = chat().insight!;
    expect(factsOf(chat({ insight: old }))).toEqual([]);
    expect(factsOf(chat({ insight: undefined }))).toEqual([]);
  });
});

describe("a fact the user removed", () => {
  const removed = forgetFact(
    chat({
      draft: { text: "Coffee?", at: 1, why: "They love coffee", cleared: "x" },
    }),
    { text: "Loves coffee", quote: "i love coffee" },
    200,
  );

  it("is gone, and so is what the waiting reply said about it", () => {
    expect(factsOf(removed).map((f) => f.text)).not.toContain("Loves coffee");
    expect(removed.draft).toMatchObject({ text: "Coffee?" });
    expect(removed.draft?.why).toBeUndefined();
    // Built on something wrong: never Autopilot's to send.
    expect(removed.draft?.cleared).toBeUndefined();
  });

  it("stays gone when new notes say it in other words", () => {
    const again = {
      ...removed,
      insight: {
        ...removed.insight!,
        interests: ["Coffee lover", "New in town"],
        facts: [
          { text: "Coffee lover", quote: "And I love coffee" },
          { text: "New in town", quote: "just moved here" },
        ],
        at: 300,
      },
    };
    expect(factsOf(again).map((f) => f.text)).toEqual(["New in town"]);
    expect(knownOf(again).interests).toEqual(["New in town"]);
  });

  it("is not told to the AI as true, but as wrong", () => {
    const known = knownOf(removed);
    expect(known.interests).toEqual(["New in town"]);
    expect(known.wrong).toEqual(["Loves coffee"]);
    // Written with it: not trusted until the notes are written again.
    expect(known.summary).toBe("");
    expect(known.dateIdeas).toEqual([]);
  });

  it("comes back with Undo", () => {
    const back = undoForget(removed, "Loves coffee");
    expect(factsOf(back).map((f) => f.text)).toContain("Loves coffee");
    expect(knownOf(back).summary).toBe(chat().insight!.summary);
  });
});
