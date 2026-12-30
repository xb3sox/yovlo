import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";

import { readReplyOptions } from "@workspace/api/utils";

import { draftFor, generateInsight, readReason } from "./ai";
import { autoDraftTick, needsInsight } from "./auto-draft";
import { forgetFact } from "./facts";
import { MAX_SYSTEM, chatResult } from "./llm";
import { nextStep } from "./stage";
import { MODES, storage, toSnapshot } from "./storage";

import type * as Llm from "./llm";
import type { Conversation, Insight } from "./storage";

vi.mock("./secrets", () => import("./secrets.fake"));
vi.mock("./llm", async (original) => ({
  ...(await original<typeof Llm>()),
  chatResult: vi.fn<typeof Llm.chatResult>(),
}));

const NOTES: Insight = {
  summary: "New here.",
  interests: ["Loves coffee"],
  vibe: "",
  dateIdeas: ["A coffee walk"],
  redFlags: [],
  facts: [{ text: "Loves coffee", quote: "i love coffee" }],
  messages: 2,
  at: 1,
};
const chat = (over: Partial<Conversation> = {}): Conversation => ({
  matchId: "m1",
  name: "Lea",
  messages: [
    { role: "me", content: "welcome to town! found a good spot yet?" },
    { role: "them", content: "Not yet, and I love coffee" },
  ],
  insight: NOTES,
  triage: { category: "needs_reply", reason: "", at: 0 },
  updatedAt: Date.now(),
  ...over,
});

const REPLY =
  "There's a tiny roastery I swear by, dangerous if you love coffee";
const OTHER = "No coffee spot yet? That's an emergency";
const WHY = "They love coffee and haven't found a spot";
const FROM = "I love coffee";
const answers = (...texts: unknown[]) => {
  for (const text of texts)
    vi.mocked(chatResult).mockResolvedValueOnce({
      text: typeof text === "string" ? text : JSON.stringify(text),
    });
};
/** One reply YOVLO writes before the user looks. */
const byItself = (c: Conversation) =>
  draftFor(c, "auto", undefined, false, undefined, false, true);
const asked = (at = 0) => {
  const { system, prompt } = vi.mocked(chatResult).mock.calls[at]![0];
  return `${system}\n${prompt}`;
};

beforeEach(() => {
  fakeBrowser.reset();
  vi.mocked(chatResult).mockReset();
  vi.stubGlobal("document", { hidden: false });
});

describe("why this reply", () => {
  it("comes in the same answer as the three replies", async () => {
    answers({ meaning: "", options: [REPLY, OTHER], from: FROM, why: WHY });
    const draft = await draftFor(chat(), "auto", undefined, true);
    expect(draft).toMatchObject({ options: [REPLY, OTHER], why: WHY });
    expect(chatResult).toHaveBeenCalledTimes(1);
  });

  it("comes with a reply written before the user looks", async () => {
    answers({ message: REPLY, from: FROM, why: WHY });
    expect(await byItself(chat())).toMatchObject({ text: REPLY, why: WHY });
    expect(chatResult).toHaveBeenCalledTimes(1);
  });

  it("never asks the server for JSON it can't read on a free draft", async () => {
    answers(REPLY);
    expect((await draftFor(chat(), "date", "coffee, Saturday")).text).toBe(
      REPLY,
    );
    const [sent] = vi.mocked(chatResult).mock.calls[0]!;
    expect(sent).toMatchObject({ free: true, json: false });
    expect(sent.system).toContain("Output only the message text");
  });

  it.each([
    ["cut after the message", `{"message": "${REPLY}", "from"`],
    ["cut in the next key", `{"message": "${REPLY}", "`],
    ["without quotes", `message: ${REPLY}, from: i love coffee, why: They do`],
    ["with the reason on its own", `${REPLY}\n{"from": "x", "why": "y"}`],
    ["in lines", `${REPLY}\nfrom: i love coffee\nwhy: They do`],
  ])("never shows the answer's format: %s", async (_, raw) => {
    answers(raw);
    expect((await byItself(chat())).text).toBe(REPLY);
  });

  it("never names a removed fact in other words", () => {
    const c = forgetFact(chat(), NOTES.facts![0]!);
    const raw = JSON.stringify({ from: FROM, why: "They love coffee" });
    expect(readReason(raw, chat(), "en")).toBe("They love coffee");
    expect(readReason(raw, c, "en")).toBe("");
    const aside = { from: "Not yet", why: "They love coffee, no spot yet" };
    expect(readReason(JSON.stringify(aside), c, "en")).toBe("");
    const other = { from: "Not yet", why: "They haven't found a spot" };
    expect(readReason(JSON.stringify(other), c, "en")).toBe(other.why);
  });

  it.each([
    ["en", "Has a dog", "Has a dog and is free", "They have a dog too"],
    ["ar", "حب القهوة", "انتقال جديد وحب للقهوة", "يحبون القهوة"],
  ] as const)(
    "knows a removed one in short or joined words (%s)",
    (l, text, ...lines) => {
      const c = chat({ forgotten: [{ text, quote: "zzzz", at: 1 }] });
      for (const why of lines)
        expect(readReason(JSON.stringify({ from: "Not yet", why }), c, l)).toBe(
          "",
        );
    },
  );

  it("a reply isn't saved when a fact is removed while it is written", async () => {
    await storage.setSettings({ actions: MODES.autopilot });
    await storage.updateConversations(() => [chat()]);
    vi.mocked(chatResult).mockImplementationOnce(async () => {
      await storage.updateConversation("m1", (x) =>
        forgetFact(x, NOTES.facts![0]!),
      );
      return { text: JSON.stringify({ message: REPLY, meeting: "no" }) };
    });
    await autoDraftTick();
    const [c] = await storage.getConversations();
    expect(c?.forgotten).toHaveLength(1);
    expect(c?.draft).toBeUndefined();
  });

  it("the way to answer survives a long style, Arabic and many removals", async () => {
    const forgotten = Array.from({ length: 20 }, (_, i) => ({
      text: `${"شيء طويل جدا ".repeat(12)}${i}`,
      quote: `q${i}`,
      at: i,
    }));
    const long = "كلام طويل بأسلوبي أنا وما أحب الاختصار أبد ".repeat(12);
    await storage.updateConversations(() => [
      {
        ...chat(),
        matchId: "m2",
        messages: Array.from({ length: 60 }, (_, i) => ({
          role: i % 2 ? ("them" as const) : ("me" as const),
          content: `${long}${i}`,
        })),
      },
    ]);
    vi.mocked(chatResult).mockResolvedValue({ text: "" });
    await draftFor(
      chat({
        forgotten,
        messages: [{ role: "them", content: "هلا وش تسوي اليوم؟" }],
      }),
      "auto",
      undefined,
      true,
    );
    const { system } = vi.mocked(chatResult).mock.calls[0]![0];
    expect(system.length).toBeLessThanOrEqual(MAX_SYSTEM);
    expect(system).toContain('"why"');
  });

  it("is saved with the draft, and never synced", async () => {
    await storage.setSettings({ actions: { ...MODES.autopilot, chat: "ask" } });
    await storage.updateConversations(() => [chat()]);
    answers({ message: REPLY, from: FROM, why: WHY });
    await autoDraftTick();
    const [c] = await storage.getConversations();
    expect(c?.draft).toMatchObject({ text: REPLY, why: WHY });
    const synced = JSON.stringify(
      toSnapshot(null, [forgetFact(c!, NOTES.facts![0]!)], []),
    );
    for (const secret of [WHY, "coffee", "forgotten", "facts", "Lea"])
      expect(synced).not.toContain(secret);
  });

  it("a plain answer is still a reply, without a reason", async () => {
    answers(REPLY);
    const draft = await byItself(chat());
    expect(draft).toMatchObject({ text: REPLY });
    expect(draft.why).toBeUndefined();
  });

  it("belongs to the reply it came with, never to a rewrite", async () => {
    answers(
      {
        options: ["Absolutely, certainly a journey"],
        from: FROM,
        why: "Not this one",
      },
      REPLY,
    );
    const draft = await draftFor(chat(), "auto", undefined, true);
    expect(draft.text).toBe(REPLY);
    expect(draft.why).toBeUndefined();
  });

  it.each([
    ["words they never wrote", { from: "I love tea", why: WHY }],
    ["the user's own words", { from: "welcome to town", why: WHY }],
    ["no words", { from: "", why: WHY }],
    ["another language", { from: FROM, why: "يحبون القهوة" }],
    ["a long story", { from: FROM, why: "coffee ".repeat(30) }],
    ["the wrong type", { from: FROM, why: ["x"] }],
  ])("is left out with %s", (_, answer) => {
    expect(readReason(JSON.stringify(answer), chat(), "en")).toBe("");
  });

  it("speaks the panel's language, not the chat's", () => {
    const raw = JSON.stringify({ from: FROM, why: "يحبون القهوة" });
    expect(readReason(raw, chat(), "ar")).toBe("يحبون القهوة");
  });

  it("an answer cut in the reason keeps every reply, on the server too", () => {
    const raw = JSON.stringify({
      meaning: "m",
      options: [REPLY, OTHER],
      from: FROM,
      why: WHY,
    });
    expect(readReplyOptions(raw)).toEqual([REPLY, OTHER]);
    for (const end of [5, 20, WHY.length + 10])
      expect(readReplyOptions(raw.slice(0, -end))).toEqual([REPLY, OTHER]);
  });
});

describe("facts with proof", () => {
  it("keeps only what they really wrote", async () => {
    answers({
      summary: "New here.",
      facts: [
        { text: "Loves coffee", quote: "I love coffee" },
        { text: "Has a dog", quote: "my dog" },
        { text: "Welcoming", quote: "welcome to town" },
        { text: "No proof" },
        null,
      ],
    });
    const result = await generateInsight(chat());
    expect(result).toMatchObject({
      insight: {
        facts: [{ text: "Loves coffee", quote: "I love coffee" }],
        interests: ["Loves coffee"],
      },
    });
  });

  it("an AI that gives no facts still gives notes", async () => {
    answers({ summary: "New here." });
    expect(await generateInsight(chat())).toMatchObject({
      insight: { summary: "New here.", facts: [] },
    });
  });

  it("a removed one is never used again", async () => {
    const c = forgetFact(chat(), NOTES.facts![0]!);
    expect(needsInsight(chat())).toBe(false);
    expect(needsInsight(c)).toBe(true);
    answers(REPLY, { summary: "New here." });
    await draftFor(c);
    expect(asked()).toContain(
      "NOT true about them, so never use it: Loves coffee",
    );
    expect(asked()).not.toContain("Interests: Loves coffee");
    await generateInsight(c);
    expect(asked(1)).toContain(
      "NOT true about them, so never use it: Loves coffee",
    );
  });
});

const talk = (theirs: string, turns: number): Conversation["messages"] =>
  Array.from({ length: turns }, (_, i) => ({
    role: i % 2 ? ("them" as const) : ("me" as const),
    content: i % 2 ? theirs : "what about you then?",
    sentAt: new Date().toISOString(),
  }));

const DRAFT = { text: REPLY, at: 1 };

describe("nextStep", () => {
  it.each([
    ["open", chat({ messages: [] })],
    ["common", chat()],
    ["askOut", chat({ messages: talk("I hike most weekends, you?", 10) })],
    ["light", chat({ messages: talk("ok cool", 10) })],
    ["time", chat({ date: { stage: "proposed", at: 1 } })],
    ["revive", chat({ triage: { category: "stale", reason: "", at: 0 } })],
    // The reply beside it is told to leave the plan to the user.
    [null, chat({ date: { stage: "proposed", at: 1 }, draft: DRAFT })],
    // What the waiting reply does, not what the clock says by now.
    ["askOut", chat({ draft: { ...DRAFT, kind: "date" } })],
    [null, chat({ draft: { ...DRAFT, kind: "number" } })],
    [
      "know",
      chat({
        messages: talk("I hike most weekends, you?", 10),
        draft: DRAFT,
      }),
    ],
    [null, chat({ date: { stage: "confirmed", at: 1 } })],
    [null, chat({ flags: ["phone"] })],
    [null, chat({ messages: [{ role: "me", content: "hey" }] })],
    [null, chat({ messages: [{ role: "them", content: "leave me alone" }] })],
  ])("is %s", (step, c) => {
    expect(nextStep(c)).toBe(step);
  });
});
