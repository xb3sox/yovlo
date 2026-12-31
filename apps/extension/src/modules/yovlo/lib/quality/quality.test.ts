import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";

import { draftFor } from "../ai";
import { chatLanguage } from "../language";
import { chatResult } from "../llm";
import { storage } from "../storage";
import { CASES, localeOf, problemsOf, toChat } from "./cases";

import type * as Llm from "../llm";

vi.mock("../secrets", () => import("../secrets.fake"));
vi.mock("../llm", async (original) => ({
  ...(await original<typeof Llm>()),
  chatResult: vi.fn<typeof Llm.chatResult>(),
}));

beforeEach(() => fakeBrowser.reset());

const byId = new Map(CASES.map((test) => [test.id, test]));

describe("the test chats", () => {
  it("are 52, half of them in Arabic", () => {
    expect(byId.size).toBe(52);
    expect(CASES.filter((test) => test.dialect)).toHaveLength(26);
  });

  it.each([...byId])("%s: the language is right", (_, test) => {
    const { lang, dialect = "msa" } = chatLanguage(
      toChat(test),
      localeOf(test),
    );
    expect(lang).toBe(localeOf(test));
    if (test.dialect)
      expect(dialect).toBe(test.isUnclear ? "msa" : test.dialect);
  });

  it.each([...byId])("%s: a good reply gets through", async (_, test) => {
    await storage.setSettings({ locale: localeOf(test) });
    vi.mocked(chatResult).mockResolvedValue({ text: test.good });
    expect((await draftFor(toChat(test))).text).toBe(test.good);
    expect(problemsOf(test, test.good)).toEqual([]);
  });
});

it.each<[string, string, string]>([
  ["en-opener-bare", "loved your bio, how was the hike?", "made up"],
  ["en-one-word", "I hope your journey was great", "reads like AI"],
  ["en-one-word", "what's your number?", "leaves Tinder"],
  ["en-one-word", "كيفك اليوم؟", "language"],
  ["en-one-word", "so ".repeat(30), "too long"],
  ["en-one-word", "", "no draft"],
  ["ar-iraqi-tea", "حلو، شلون يومك؟", "generic"],
  ["ar-gulf-how", "ازيك عامل ايه دلوقتي؟", "dialect"],
])("%s: %j is caught", (id, draft, problem) => {
  expect(problemsOf(byId.get(id)!, draft)).toContain(problem);
});
