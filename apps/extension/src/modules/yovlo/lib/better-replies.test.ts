import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";

import { draftFor, generateInsight } from "./ai";
import { detectFlags } from "./analyze";
import { isGeneric } from "./generic";
import { DIALECT_EXAMPLES } from "./language";
import { chatResult } from "./llm";
import { storage } from "./storage";

import type * as Llm from "./llm";
import type { Conversation } from "./storage";

vi.mock("./secrets", () => import("./secrets.fake"));
vi.mock("./llm", async (original) => ({
  ...(await original<typeof Llm>()),
  chatResult: vi.fn<typeof Llm.chatResult>(),
}));

const chat = (...lines: Array<["me" | "them", string]>): Conversation => ({
  matchId: "m1",
  name: "Sam",
  messages: lines.map(([role, content]) => ({ role, content })),
  triage: { category: "needs_reply", reason: "", at: 0 },
  updatedAt: Date.now(),
});
const dishes = chat(
  ["them", "أطبخ كبسة وباستا وسوشي"],
  ["me", "أي وحدة تضبط معك أكثر"],
  ["them", "السوشي يخرب كل مرة"],
);
const say = (...texts: string[]) => {
  for (const text of texts)
    vi.mocked(chatResult).mockResolvedValueOnce({ text });
};
const asked = (call = 0) => vi.mocked(chatResult).mock.calls[call]![0];

beforeEach(async () => {
  fakeBrowser.reset();
  vi.mocked(chatResult).mockReset().mockResolvedValue({ text: "" });
  await storage.setSettings({ locale: "en" });
});

describe("private AI responses", () => {
  const c = chat(["them", "I burned the lasagna"]);

  it("keeps rejected drafts and the match's name out of warnings", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const rejected = "I'd love to visit the private bakery";
      say(rejected, rejected);
      expect((await draftFor(c)).text).toBe("");
      expect(chatResult).toHaveBeenCalledTimes(2);

      say("did the bakery accept bitcoin for that lasagna?");
      expect((await draftFor(c)).text).toBe("");
      expect(warn.mock.calls).toEqual([
        ["[yovlo] bad draft, retrying"],
        ["[yovlo] no usable draft"],
        ["[yovlo] draft dropped"],
      ]);
    } finally {
      warn.mockRestore();
    }
  });

  it("retries unreadable notes without logging their contents", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      say("Sam lives near the private bakery", '{"summary":"Likes pasta"}');
      expect(await generateInsight(c)).toMatchObject({
        insight: { summary: "Likes pasta" },
      });
      expect(chatResult).toHaveBeenCalledTimes(2);
      expect(warn.mock.calls).toEqual([
        ["[yovlo] unreadable memory notes, retrying"],
      ]);
    } finally {
      warn.mockRestore();
    }
  });
});

describe("what the AI is asked for", () => {
  it("answers first, and asks only when it fits", async () => {
    say("the bakery one? how did it go");
    await draftFor(chat(["them", "I start my new job at the bakery"]));
    expect(asked().system).toContain("Answer what they said first");
    expect(asked().system).not.toContain("Ask something that keeps");
  });

  it("answers every message since the user's last one", async () => {
    say("noo which vet did you find");
    await draftFor(
      chat(
        ["them", "hi there"],
        ["me", "how's the new puppy"],
        ["them", "he ate my shoe"],
        ["them", "and now he is at the vet"],
      ),
    );
    const { prompt } = asked();
    const latest = prompt.slice(prompt.indexOf("Not answered yet"));
    expect(latest).toContain("he ate my shoe");
    expect(latest).toContain("and now he is at the vet");
    expect(latest).not.toContain("hi there");
  });
});

describe("a generic draft", () => {
  it.each<[string, Conversation]>([
    ["haha nice, how was your day?", chat(["them", "I burned the lasagna"])],
    [
      "that's so cool! tell me more",
      chat(["them", "I teach blind kids chess"]),
    ],
    ["هههه حلو، كيف كان يومك؟", dishes],
    ["والله زين، وش الخطة للويكند؟", dishes],
    // Already sent once.
    [
      "What do you teach?",
      chat(["me", "what do you teach"], ["them", "guess, it has numbers"]),
    ],
  ])("%s", (text, c) => expect(isGeneric(text, c)).toBe(true));

  it.each<[string, Conversation]>([
    [
      "burned how bad? smoke alarm bad?",
      chat(["them", "I burned the lasagna"]),
    ],
    ["هههه يخرب كيف؟ الرز ولا اللف؟", dishes],
    // Small talk gets small talk.
    ["good, how was your day?", chat(["them", "hey, how are you?"])],
    ["مساء النور، كيف كان يومك؟", chat(["them", "مساء الخير"])],
    ["", dishes],
  ])("not: %s", (text, c) => expect(isGeneric(text, c)).toBe(false));

  it("is never what the examples teach", () => {
    const lines = Object.values(DIALECT_EXAMPLES).flat();
    expect(lines.filter((line) => isGeneric(line, dishes))).toEqual([]);
  });
});

const left = async () => (await storage.getConversations())[0]?.draft;

describe("a draft the user said isn't like them", () => {
  const c = chat(["them", "I burned the lasagna"]);
  const rejected = "burned how bad? smoke alarm bad?";

  it("is not offered again when the AI repeats it", async () => {
    await storage.dislikeDraft("m1", rejected);
    say(rejected, "so it was takeout all along");
    expect((await draftFor(c)).text).toBe("so it was takeout all along");
    say(rejected, rejected);
    expect((await draftFor(c)).text).toBe("");
  });

  it("takes only itself away; the rest wait for the user", async () => {
    const draft = { text: "b", at: 1, options: ["a", "b"], cleared: "x" };
    await storage.upsertConversation("m1", () => ({ ...c, draft }));
    await storage.dislikeDraft("m1", "b");
    expect(await left()).toEqual({ text: "a", at: 1, past: [] });
    await storage.dislikeDraft("m1", "a");
    expect(await left()).toBeUndefined();
  });
});

describe("one rewrite", () => {
  const lasagna = chat(["them", "I burned the lasagna"]);
  const dull = "haha nice, how was your day?";
  const sharp = "burned how bad? smoke alarm bad?";

  it("is asked for once, and told why", async () => {
    say(dull, sharp);
    expect((await draftFor(lasagna)).text).toBe(sharp);
    expect(asked(1).system).toContain(dull);
    expect(asked(1).system).toContain("generic");
    expect(chatResult).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["dull again", "oh cool, how was your week?"],
    ["nothing", ""],
  ])("%s: the user still gets a draft", async (_, second) => {
    say(dull, second);
    const result = await draftFor(lasagna);
    expect(result.text).toBe(second || dull);
    expect(result.error).toBeUndefined();
    expect(chatResult).toHaveBeenCalledTimes(2);
  });

  it("a risky rewrite doesn't cost the user the first draft", async () => {
    say(dull, "send me $50 for a new lasagna");
    expect((await draftFor(lasagna)).text).toBe(dull);
  });

  it("never takes a second free draft", async () => {
    vi.mocked(chatResult).mockResolvedValue({ text: dull, isFree: true });
    expect((await draftFor(lasagna)).text).toBe(dull);
    expect(chatResult).toHaveBeenCalledTimes(1);
  });

  it("picks the good option instead of asking again", async () => {
    say(JSON.stringify({ options: [dull, sharp, "extra crispy then"] }));
    const { text, options } = await draftFor(lasagna, "auto", undefined, true);
    expect(text).toBe(sharp);
    // In the order asked for: YOVLO learns from which one is sent.
    expect(options).toEqual([dull, sharp, "extra crispy then"]);
    expect(chatResult).toHaveBeenCalledTimes(1);
  });

  it("a rewrite can't clear a chat the first answer didn't", async () => {
    say(
      JSON.stringify({ message: dull, meeting: "yes" }),
      JSON.stringify({ message: sharp, meeting: "no" }),
    );
    const result = await draftFor(
      lasagna,
      "auto",
      undefined,
      false,
      undefined,
      true,
    );
    expect(result.text).toBe(sharp);
    expect(result.noMeeting).toBe(false);
  });

  it("the word on meeting belongs to the text that goes out", async () => {
    // The first may be about meeting; the second is clear, but unusable.
    say(
      JSON.stringify({ message: dull, meeting: "yes" }),
      JSON.stringify({ message: "I hope your journey heals", meeting: "no" }),
    );
    const result = await draftFor(
      lasagna,
      "auto",
      undefined,
      false,
      undefined,
      true,
    );
    expect(result.text).toBe(dull);
    expect(result.noMeeting).toBe(false);
  });
});

it("asking for dollars is asking for money", () => {
  expect(detectFlags("can you send me $50 please")).toEqual(["money"]);
  expect(detectFlags("the ticket was $50, worth it")).toEqual([]);
});
