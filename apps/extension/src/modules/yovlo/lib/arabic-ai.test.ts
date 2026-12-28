import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";

import { sendMessage } from "~/lib/messaging";

import { generateInsight } from "./ai";
import { aiNeed, canWriteOnOpen, forArabic, freeDraftsShown } from "./ai-need";
import { autoDraftTick } from "./auto-draft";
import { checkDone } from "./checked.fake";
import { chatResult } from "./llm";
import { DEFAULT_SETTINGS, MODES, storage } from "./storage";

import type { AiNeedInput } from "./ai-need";
import type { Conversation, Settings } from "./storage";

// The browser's own AI writes poor Arabic: it never gets an Arabic chat.

vi.mock("./secrets", () => import("./secrets.fake"));
vi.mock("~/lib/messaging", () => ({
  Message: { AI_CHAT: "ai:chat" },
  sendMessage: vi.fn<(...args: unknown[]) => Promise<string>>(),
}));

const send = vi.mocked(sendMessage as (...args: unknown[]) => Promise<string>);
const browserAi = vi.fn<(prompt: string) => Promise<string>>();
const arabic = { system: "s", prompt: "p", arabic: true };

const use = async (settings: Partial<Settings>) => {
  // The fake key store outlives a test: every choice starts over.
  await storage.setSettings({ aiProvider: "auto", ...settings });
};
const cloudOn = async () => {
  await storage.setCloudAi(true);
  await storage.setCloudConsent("user-1");
};

beforeEach(async () => {
  fakeBrowser.reset();
  send.mockReset();
  browserAi.mockReset().mockResolvedValue("that sounds fun, how did it go?");
  vi.stubGlobal("location", { protocol: "https:" });
  vi.stubGlobal("document", { hidden: false });
  vi.stubGlobal("LanguageModel", {
    availability: async () => "available",
    create: async () => ({ prompt: browserAi, destroy: () => undefined }),
  });
  await storage.setAutoRegion(true);
});

describe("an Arabic draft", () => {
  it("is not written by a picked browser AI, nor sent to Cloud instead", async () => {
    await cloudOn();
    await use({ aiProvider: "builtin" });
    expect(await chatResult(arabic)).toEqual({ text: "", error: "arabic" });
    expect(browserAi).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it("goes to Cloud once it is on", async () => {
    await cloudOn();
    await use({ aiOrder: ["builtin", "cloud"] });
    send.mockResolvedValue("هلا");
    expect((await chatResult(arabic)).text).toBe("هلا");
    expect(browserAi).not.toHaveBeenCalled();
  });

  it("says why when only the browser's AI is there, not that AI is broken", async () => {
    await use({ aiOrder: ["builtin"] });
    expect((await chatResult(arabic)).error).toBe("arabic");
    expect(await fakeBrowser.storage.local.get("aiOk")).toEqual({});
  });

  it("names the user's own AI when that is what failed", async () => {
    await use({ aiOrder: ["builtin", "ollama"], ollamaModel: "qwen" });
    send.mockRejectedValue(new TypeError("refused"));
    expect((await chatResult(arabic)).error).toBe("ollama");
  });

  it("does not blame a browser AI that isn't there", async () => {
    vi.stubGlobal("LanguageModel", undefined);
    await use({ aiProvider: "builtin" });
    expect((await chatResult(arabic)).error).toBe("unavailable");
  });
});

it("still writes English with the browser's AI", async () => {
  await use({ aiProvider: "builtin" });
  const { text } = await chatResult({ system: "s", prompt: "p" });
  expect(text).toBe("that sounds fun, how did it go?");
});

const chat = (matchId: string, theirs: string): Conversation => ({
  matchId,
  name: "Sam",
  messages: [
    { role: "me", content: "hey" },
    { role: "them", content: theirs },
  ],
  triage: { category: "needs_reply", reason: "", at: 0 },
  updatedAt: Date.now(),
});

it("takes no notes on an Arabic chat with the browser's AI", async () => {
  await use({ aiProvider: "builtin" });
  expect(await generateInsight(chat("m1", "شلونك اليوم؟"))).toEqual({
    error: "noAi",
    code: "arabic",
  });
  expect(browserAi).not.toHaveBeenCalled();
});

it.each<[string, Partial<Settings>]>([
  ["with only the browser's AI", { aiProvider: "builtin" }],
  [
    "while the user's own AI is down",
    { aiOrder: ["ollama", "builtin"], ollamaModel: "qwen" },
  ],
])("Arabic chats don't hold up the others %s", async (_, settings) => {
  send.mockRejectedValue(new TypeError("refused"));
  await use({ ...settings, actions: MODES.copilot });
  await checkDone();
  await storage.updateConversations(() => [
    chat("a1", "شلونك اليوم؟"),
    chat("a2", "وش تسوي الحين؟"),
    chat("a3", "هلا والله"),
    chat("e1", "I went hiking yesterday, you?"),
  ]);
  browserAi.mockImplementation(async (prompt) =>
    prompt.startsWith("Their name")
      ? '{"summary":"Likes hiking.","interests":["hiking"]}'
      : "that sounds fun, how did it go?",
  );
  await autoDraftTick();

  const saved = new Map(
    (await storage.getConversations()).map((c) => [c.matchId, c]),
  );
  expect(saved.get("e1")?.insight?.summary).toBe("Likes hiking.");
  expect(saved.get("e1")?.draft?.text).toBe("that sounds fun, how did it go?");
  for (const id of ["a1", "a2", "a3"]) {
    expect(saved.get(id)?.draft).toBeUndefined();
    expect(saved.get(id)?.insight).toBeUndefined();
    // Drafted as soon as another AI is there: nothing was given up on.
    expect(saved.get(id)?.noDraft).toBeUndefined();
  }
});

describe("what an Arabic chat needs", () => {
  const input: AiNeedInput = {
    settings: DEFAULT_SETTINGS,
    builtin: "available",
    account: { userId: "user-1", isPending: false, cloudAi: false },
    cloudAi: false,
    consent: null,
  };
  const free = { ...input.account, freeDrafts: 5 };

  it("is another AI, though English is ready", () => {
    expect(aiNeed(input)).toBeNull();
    expect(aiNeed(forArabic(input))).toBe("connect");
  });

  it("is Cloud, one tap away, with free drafts", () => {
    expect(aiNeed(forArabic({ ...input, account: free }))).toBe("cloudOff");
  });

  it("never spends a free draft on opening, and shows what is left", () => {
    const on = { ...input, account: free, freeConsent: "user-1" };
    expect(canWriteOnOpen(on)).toBe(true);
    expect(canWriteOnOpen(forArabic(on))).toBe(false);
    expect(freeDraftsShown(forArabic(on))).toBe(5);
  });

  it("is unknown until the browser answered", () => {
    expect(aiNeed(forArabic({ ...input, builtin: null }))).toBeNull();
  });
});
