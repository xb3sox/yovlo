// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";

import { draftFor } from "./ai";
import { chatResult } from "./llm";
import { aimOf, stageOf } from "./stage";
import { storage } from "./storage";
import { genderOf } from "./tinder";

import type * as Llm from "./llm";
import type { Conversation } from "./storage";

vi.mock("./secrets", () => import("./secrets.fake"));
vi.mock("./llm", async (original) => ({
  ...(await original<typeof Llm>()),
  chatResult: vi.fn<typeof Llm.chatResult>(),
}));

type Line = ["me" | "them", string];
const chat = (...lines: Line[]): Conversation => ({
  matchId: "noa",
  name: "Noa",
  messages: lines.map(([role, content]) => ({ role, content })),
  triage: { category: "needs_reply", reason: "", at: 0 },
  updatedAt: Date.now(),
});
const turns = (count: number, theirs: string, mine = "ok nice one"): Line[] =>
  Array.from({ length: count }).flatMap((): Line[] => [
    ["me", mine],
    ["them", theirs],
  ]);

/** What the AI is told when it writes three to choose from. */
const threeFor = async (c: Conversation, locale: "ar" | "en") => {
  vi.mocked(chatResult).mockClear();
  await storage.setSettings({ locale });
  await draftFor(c, "auto", undefined, true);
  return vi.mocked(chatResult).mock.calls[0]![0].system ?? "";
};

describe("the stage of a chat", () => {
  it("starts with looking for something they share", () => {
    expect(stageOf(chat(["them", "I climb on weekends"]))).toBe("start");
  });
  it("then builds on the topic", () => {
    const quiet = chat(...turns(5, "the climbing wall was so tall today"));
    quiet.date = { stage: "proposed", at: 0 };
    expect(stageOf(quiet)).toBe("warm");
  });
  it("stops interviewing once the answers get short", () => {
    expect(stageOf(chat(...turns(5, "yeah")))).toBe("fading");
  });
  it("an answered question is not followed by another, in Arabic too", () => {
    const line = "ask nothing this time";
    expect(aimOf(chat(["me", "why?"], ["them", "hm"]))).toContain(line);
    expect(aimOf(chat(["me", "ليش؟"], ["them", "اي"]))).toContain(line);
    // They asked back, or the user said something instead.
    const back = chat(["me", "why?"], ["them", "hm"], ["them", "and you?"]);
    expect(aimOf(back)).not.toContain(line);
    expect(aimOf(chat(["me", "ok"], ["them", "hm"]))).not.toContain(line);
    expect(aimOf(chat(["them", "hm"]))).not.toContain(line);
  });
});

const systemFor = async (c: Conversation, locale: "ar" | "en" = "en") => {
  await storage.setSettings({ locale });
  await draftFor(c);
  return vi.mocked(chatResult).mock.calls[0]![0].system;
};

describe("what the AI is told", () => {
  beforeEach(async () => {
    fakeBrowser.reset();
    vi.mocked(chatResult)
      .mockReset()
      .mockResolvedValue({ text: "الجدار العالي ولا القصير؟ هههه" });
  });

  it("to leave them something to answer, for where the chat is", async () => {
    const c = chat(["them", "I climb on weekends"]);
    const system = await systemFor(c);
    expect(system).toContain("leave one easy thing for them to pick up");
    expect(system).toContain(aimOf(c));
  });

  it("to do what they ask, and that ضحكني is a request", async () => {
    const c = chat(["me", "وش آخر شي ضحكك؟"], ["them", "انت ضحكني"]);
    const system = await systemFor(c, "ar");
    expect(system).toContain("do it right there in the reply");
    expect(system).toContain("ضحكتني");
  });

  it("their gender in Arabic, and nothing about it in English", async () => {
    const arabic = chat(["them", "اتسلق كل ويكند"]);
    expect(await systemFor({ ...arabic, gender: "woman" }, "ar")).toContain(
      "The match is a woman",
    );
    vi.mocked(chatResult).mockClear();
    expect(await systemFor(arabic, "ar")).toContain("if unsure");
    vi.mocked(chatResult).mockClear();
    const english = chat(["them", "I climb on weekends"]);
    expect(await systemFor({ ...english, gender: "man" })).not.toContain(
      "The match is a",
    );
  });

  it("to settle their gender first, only when the profile doesn't say", async () => {
    const arabic = chat(["them", "توني راجع من الدوام"]);
    // Before "meaning": that is in English, where "Noa" may be anyone.
    expect(await threeFor(arabic, "ar")).toMatch(
      /in this order: "gender".*"meaning"/,
    );
    expect(await threeFor({ ...arabic, gender: "man" }, "ar")).not.toContain(
      '"gender"',
    );
    const english = chat(["them", "I climb on weekends"]);
    expect(await threeFor(english, "en")).not.toContain('"gender"');
  });

  it("their gender once more, right before it writes Arabic", async () => {
    const lastLine = async (c: Conversation, locale?: "ar") => {
      vi.mocked(chatResult).mockClear();
      await systemFor(c, locale);
      const { prompt } = vi.mocked(chatResult).mock.calls[0]![0];
      return prompt.split("\n").at(-1);
    };
    const arabic = chat(["them", "اتسلق كل ويكند"]);
    expect(await lastLine({ ...arabic, gender: "man" }, "ar")).toContain(
      "The match is a man",
    );
    expect(await lastLine(arabic, "ar")).toContain("the gender this chat");
    const english = chat(["them", "I climb on weekends"]);
    expect(await lastLine({ ...english, gender: "man" })).not.toMatch(
      /gender|The match is/,
    );
  });
});

const page = (heading: string, facts: string[], open = "Noa") => {
  document.body.innerHTML = `<nav aria-label="${open}"></nav>
    <aside><ul><li>Woman</li></ul></aside>
    <aside><h1>${heading}</h1><ul>${facts.map((f) => `<li><div>${f}</div></li>`).join("")}</ul></aside>`;
  return genderOf(document);
};

describe("their gender, from the profile beside the chat", () => {
  it.each([
    ["Noa 25", ["5 km away", "Woman"], "woman"],
    ["Noa", ["Man"], "man"],
    ["Noa ٢٥", ["امرأة"], "woman"],
    ["Noa 25", ["Mujer"], "woman"],
    ["Noa 25", ["Trans woman"], "woman"],
  ])("%s: %j", (heading, facts, gender) =>
    expect(page(heading, facts)).toBe(gender),
  );
  it.each([
    ["the last chat's profile", "Sara 25", ["Woman"]],
    ["a longer name", "Noah 25", ["Man"]],
    ["not said", "Noa 25", ["Non-binary"]],
    ["both", "Noa 25", ["Woman", "Man"]],
    ["only mentioned", "Noa 25", ["Woman in tech"]],
  ])("unknown: %s", (_, heading, facts) =>
    expect(page(heading, facts)).toBeUndefined(),
  );
  it("unknown with no chat open", () =>
    expect(page("Noa 25", ["Woman"], "")).toBeUndefined());
});
