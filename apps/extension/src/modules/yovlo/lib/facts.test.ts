import { describe, expect, it } from "vitest";

import {
  MAX_FACTS,
  factsOf,
  forgetFact,
  knownOf,
  saidIn,
  undoForget,
  withNotes,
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

  it.each([
    ["I don't like coffee", "like coffee"],
    ["I'm not vegan", "vegan"],
    ["do you love hiking?", "love hiking"],
    ["ما أحب القهوة", "أحب القهوة"],
    ["مو نباتية", "نباتية"],
    ["I haven't been to Italy", "been to Italy"],
    ["أحب الشاي وما أحب القهوة", "أحب القهوة"],
    ["لا أحب الشاي ولا القهوة", "القهوة"],
    ["do you like to go hiking?", "go hiking"],
    ["تحب القهوة؟", "تحب القهوة"],
    ["قهوه دوست ندارم", "قهوه دوست"],
    ["I'm not sure I love coffee", "I love coffee"],
    ["القهوة ما أحبها", "القهوة"],
    ["coffee isn't for me", "coffee"],
    ["I hate hiking", "hiking"],
  ])("never proves the opposite: %s", (content, quote) => {
    const c = chat({ messages: [{ role: "them", content }] });
    expect(saidIn(c, quote)).toBeUndefined();
  });

  it.each([
    ["No way, I love coffee", "I love coffee"],
    ["how about you? love hiking here", "love hiking"],
    ["I don't like coffee", "I don't like coffee"],
    ["no I just moved here", "I just moved here"],
    ["not yet I just moved here", "I just moved here"],
    ["لا توني نقلت هنا", "توني نقلت هنا"],
    ["I love coffee and you?", "love coffee"],
    ["قهوه دوست دارم", "قهوه دوست دارم"],
    ["توني نقلت هنا ولا أعرف أحد", "نقلت هنا"],
  ])("still hears it in: %s", (content, quote) => {
    const c = chat({ messages: [{ role: "them", content }] });
    expect(saidIn(c, quote)).toBeDefined();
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

  it("tells two facts in one sentence apart", () => {
    const quote = "I love coffee and hiking";
    const facts = [
      { text: "Loves coffee", quote },
      { text: "Loves hiking", quote },
    ];
    const c = chat({
      messages: [{ role: "them", content: quote }],
      insight: {
        ...chat().insight!,
        facts,
        interests: facts.map((f) => f.text),
      },
    });
    expect(factsOf(c).map((f) => f.text)).toEqual([
      "Loves coffee",
      "Loves hiking",
    ]);
    const without = forgetFact(c, facts[0]!, 200);
    expect(factsOf(without).map((f) => f.text)).toEqual(["Loves hiking"]);
    expect(knownOf(without).interests).toEqual(["Loves hiking"]);
  });

  it("does so when the notes are in another language than the chat", () => {
    const quote = "I love coffee and hiking";
    const facts = [
      { text: "حب القهوة", quote },
      { text: "حب المشي", quote },
    ];
    const c = chat({
      messages: [{ role: "them", content: quote }],
      insight: { ...chat().insight!, facts, interests: [] },
    });
    expect(factsOf(c)).toHaveLength(2);
    const without = forgetFact(c, facts[0]!, 200);
    expect(factsOf(without).map((f) => f.text)).toEqual(["حب المشي"]);
  });

  it("shows nothing for a flagged chat, or notes from before facts", () => {
    expect(factsOf(chat({ flags: ["phone"] }))).toEqual([]);
    const { facts: _, ...old } = chat().insight!;
    expect(factsOf(chat({ insight: old }))).toEqual([]);
    expect(factsOf(chat({ insight: undefined }))).toEqual([]);
  });
});

describe("a fact the user removed", () => {
  const COFFEE = { text: "Loves coffee", quote: "i love coffee" };
  const removed = forgetFact(
    chat({ draft: { text: "Coffee?", at: 1, why: "They love coffee" } }),
    COFFEE,
    200,
  );

  it("is gone, and so is what the waiting reply said about it", () => {
    expect(factsOf(removed).map((f) => f.text)).not.toContain("Loves coffee");
    expect(removed.draft).toMatchObject({ text: "Coffee?" });
    expect(removed.draft?.why).toBeUndefined();
  });

  it("leaves a reply Autopilot could have sent to the user", () => {
    const draft = { text: "Coffee?", at: 1, cleared: "x" };
    const left = forgetFact(chat({ draft }), COFFEE).draft;
    expect(left?.text).toBe("Coffee?");
    expect(left?.cleared).toBeUndefined();
  });

  it("stays gone when new notes quote it a little differently", () => {
    const messages = [
      { role: "them" as const, content: "I love coffee so much" },
    ];
    const c = forgetFact(chat({ messages }), COFFEE, 200);
    const facts = [{ text: "Coffee lover", quote: "love coffee so much" }];
    const again = { ...c, insight: { ...c.insight!, facts, at: 300 } };
    expect(factsOf(again)).toEqual([]);
  });

  it("is kept once, however often the save is tried", () => {
    expect(forgetFact(removed, COFFEE, 201)).toBe(removed);
  });

  it("stays out when notes were being written at that moment", () => {
    const late = { ...chat().insight!, at: 900 };
    const saved = withNotes(removed, late, chat());
    expect(factsOf(saved).map((f) => f.text)).not.toContain("Loves coffee");
    expect(knownOf(saved).summary).toBe("");
    // Written after it, knowing it: as good as any.
    expect(knownOf(withNotes(removed, late, removed)).summary).toBe(
      late.summary,
    );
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

  it("stays gone when no word of it is the same", () => {
    const quote = "I just moved here";
    const c = forgetFact(chat(), { text: "Moved recently", quote }, 200);
    const facts = [{ text: "New here", quote }];
    const again = { ...c, insight: { ...c.insight!, facts, at: 300 } };
    expect(factsOf(again)).toEqual([]);
  });

  it("comes back with Undo while the notes are being written without it", () => {
    const late = { ...chat().insight!, facts: [], interests: [], at: 900 };
    const saved = withNotes(undoForget(removed, COFFEE), late, removed);
    expect(factsOf(saved).map((f) => f.text)).toEqual(["Loves coffee"]);
    expect(knownOf(saved).interests).toEqual(["Loves coffee"]);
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
    const back = undoForget(removed, COFFEE);
    expect(factsOf(back).map((f) => f.text)).toContain("Loves coffee");
    expect(knownOf(back).summary).toBe(chat().insight!.summary);
  });

  it("comes back even after the notes were written without it", () => {
    const insight = {
      ...chat().insight!,
      interests: ["New in town"],
      facts: [{ text: "New in town", quote: "just moved here" }],
      at: 300,
    };
    const back = undoForget({ ...removed, insight }, COFFEE);
    expect(factsOf(back).map((f) => f.text)).toEqual([
      "Loves coffee",
      "New in town",
    ]);
    expect(knownOf(back).interests).toContain("Loves coffee");
  });
});
