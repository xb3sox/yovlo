import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { browser } from "wxt/browser";
import { fakeBrowser } from "wxt/testing/fake-browser";

import {
  accentForAi,
  readAccents,
  spokenLanguage,
  suggestAccent,
  withAccent,
} from "./accents";
import { voiceSystem } from "./ai";
import { learnStyle, memoryPrompt } from "./learn";
import {
  DEFAULT_SETTINGS,
  DEFAULT_STATS,
  normalizeSettings,
  storage,
  toSnapshot,
} from "./storage";

import type { Conversation, Message, Settings } from "./storage";

const at = (i: number) =>
  new Date(1_700_000_000_000 + i * 60_000).toISOString();

const chat = (
  messages: Array<[Message["role"], string]>,
  extra: Partial<Conversation> = {},
): Conversation => ({
  matchId: extra.matchId ?? "1",
  name: "Sara",
  updatedAt: 1,
  messages: messages.map(([role, content], i) => ({
    id: `${extra.matchId ?? "1"}-${i}`,
    role,
    content,
    sentAt: at(i),
  })),
  ...extra,
});

const detects = (language: string, isReliable = true) =>
  vi.spyOn(browser.i18n, "detectLanguage").mockImplementation((async () => ({
    isReliable,
    languages: [{ language, percentage: 95 }],
  })) as never);

const EGYPTIAN = chat([["them", "ازيك عامل ايه دلوقتي؟ عايز اعرف"]]);

vi.mock("./secrets", () => import("./secrets.fake"));

beforeEach(() => fakeBrowser.reset());
afterEach(() => vi.restoreAllMocks());

describe("saved accents", () => {
  it("reads settings saved before accents existed", () => {
    const { accents: _, ...old } = DEFAULT_SETTINGS;
    expect(normalizeSettings(old as Settings).accents).toEqual([]);
  });

  it("keeps known accents only, one per language", () => {
    expect(
      readAccents(["ar-SA", "ar-EG", "en-GB", "xx-YY", "en-FR", 5, "it"]),
    ).toEqual(["ar-SA", "en-GB", "it"]);
    expect(readAccents(["constructor", "ar-SA-x", "", null])).toEqual([]);
    expect(readAccents("ar-SA")).toEqual([]);
  });

  it("replaces a language's accent in place", () => {
    expect(withAccent(["ar-SA", "en-GB"], "ar-KW")).toEqual(["ar-KW", "en-GB"]);
    expect(withAccent(["ar-SA"], "fr-CA")).toEqual(["ar-SA", "fr-CA"]);
  });

  it("never sync, and neither does a chat's own pick", () => {
    const synced = JSON.stringify(
      toSnapshot(null, [{ ...EGYPTIAN, accent: "ar-LB" }], []),
    );
    expect(synced).not.toContain("ar-LB");
  });
});

describe("spokenLanguage", () => {
  const settings = { locale: "en" as const, accents: ["ar-SA", "en-GB"] };

  it("writes the user's accent, whatever dialect the match writes", async () => {
    expect(await spokenLanguage(EGYPTIAN, settings)).toEqual({
      lang: "ar",
      accent: "ar-SA",
      dialect: "gulf",
    });
  });

  it("follows the match's dialect when no accent was picked", async () => {
    expect(
      await spokenLanguage(EGYPTIAN, { locale: "en", accents: [] }),
    ).toEqual({ lang: "ar", dialect: "egyptian" });
  });

  it("lets one chat use another accent", async () => {
    const c = { ...EGYPTIAN, accent: "ar-EG" };
    expect((await spokenLanguage(c, settings)).accent).toBe("ar-EG");
  });

  it("answers in the match's language, not in the first one listed", async () => {
    const c = chat([["them", "how was your weekend?"]]);
    expect(await spokenLanguage(c, settings)).toEqual({
      lang: "en",
      accent: "en-GB",
    });
  });

  it("knows the user's other languages from the browser", async () => {
    const accents = ["ar-SA", "fr-CA"];
    const c = chat([["them", "Salut, tu fais quoi de beau ce soir ?"]]);
    detects("fr");
    expect(await spokenLanguage(c, { locale: "en", accents })).toMatchObject({
      accent: "fr-CA",
      isOther: true,
    });
    // Not one the user writes: nothing changes.
    detects("de");
    expect(
      (await spokenLanguage(c, { locale: "en", accents })).isOther,
    ).toBeUndefined();
  });

  it("does not let an unsure guess beat clear English", async () => {
    detects("fr", false);
    const c = chat([["them", "what are you up to tonight?"]]);
    const language = await spokenLanguage(c, {
      locale: "en",
      accents: ["fr-CA"],
    });
    expect(language.isOther).toBeUndefined();
  });
});

describe("suggestAccent", () => {
  const mine = (...texts: string[]) => [
    chat(texts.map((text) => ["me", text] as [Message["role"], string])),
  ];
  const gulf = ["وش تسوي الحين", "ابي اطلع شوي", "وايد حلو والله"];

  it("goes by what the user writes, then by the browser", () => {
    expect(suggestAccent("ar", mine(...gulf), ["en-US"])).toBe("ar-SA");
    expect(suggestAccent("ar", mine(...gulf), ["ar-KW"])).toBe("ar-KW");
    expect(suggestAccent("ar", mine(...gulf), ["ar-EG"])).toBe("ar-SA");
    expect(suggestAccent("ar", [], ["ar-EG"])).toBe("ar-EG");
    expect(suggestAccent("en", [], ["fr", "en-AU"])).toBe("en-AU");
    expect(suggestAccent("it", [], [])).toBe("it");
  });

  it("does not take Autopilot's messages for the user's", () => {
    const egyptian = ["ازيك عامل ايه", "عايز اشوف ده", "كده حلو اوي"];
    const [c] = mine(...egyptian);
    expect(suggestAccent("ar", [{ ...c!, autoTried: egyptian }], [])).toBe(
      "ar-SA",
    );
  });
});

describe("what the AI is told", () => {
  it("names the accent and says it always wins", async () => {
    await storage.setSettings({ accents: ["ar-SA", "en-GB"] });
    const arabic = await voiceSystem(
      "TASK",
      await spokenLanguage(EGYPTIAN, await storage.getSettings()),
    );
    expect(arabic).toContain(accentForAi("ar-SA"));
    expect(arabic).toMatch(/even if the match writes another/);
    expect(arabic).not.toContain("Egyptian");

    const english = await voiceSystem("TASK", { lang: "en", accent: "en-GB" });
    expect(english).toContain("British English");
  });

  it("writes only in another language the user added", async () => {
    const french = await voiceSystem("TASK", {
      lang: "en",
      accent: "fr-CA",
      isOther: true,
    });
    expect(french).toContain("Write ONLY in Canadian French");
  });
});

describe("learning", () => {
  const texts = ["haha yeah totally", "haha same here", "coffee was so good"];
  const more = ["haha no way", "coffee again tomorrow", "coffee is life haha"];

  it("ignores what Autopilot wrote, and keeps what the user sent", () => {
    const own = chat(
      [...texts, ...more].map((text) => ["me", text] as ["me", string]),
    );
    expect(learnStyle([own])?.sample).toBe(6);
    expect(learnStyle([{ ...own, autoTried: texts }])).toBeNull();
    expect(
      learnStyle([{ ...own, autoTried: texts, manual: texts }])?.sample,
    ).toBe(6);
    expect(
      memoryPrompt([{ ...own, autoTried: [...texts, ...more] }], "en"),
    ).toBe("");
  });

  it("keeps each language's habits apart", () => {
    const english = [...texts, ...more].map((t) => ["me", t] as ["me", string]);
    const arabic = ["هلا وش اخبارك", "وش تسوي اليوم", "ههههه حلو", "طيب تمام"];
    const both = chat([
      ...english,
      ...[...arabic, "وش رايك"].map((t) => ["me", t] as ["me", string]),
    ]);
    expect(learnStyle([both], { lang: "ar" })?.sample).toBe(5);
    expect(learnStyle([both], { lang: "ar" })?.words).not.toContain("coffee");
    expect(learnStyle([both], { lang: "en" })?.laugh).toBe("haha");
  });

  it("drops examples in another dialect than the user's", () => {
    const c = chat([
      ["me", "وش تسوي الحين يا بطل"],
      ["me", "طيب حلو جدا هذا"],
      ["me", "ابي اطلع شوي اليوم"],
      ["me", "تمام اتفقنا على كذا"],
      ["me", "ازيك عامل ايه دلوقتي"],
    ]);
    expect(memoryPrompt([c], "ar")).toContain("دلوقتي");
    expect(memoryPrompt([c], "ar", { dialect: "gulf" })).not.toContain(
      "دلوقتي",
    );
  });

  it("forgets on request, and learns again from new messages", async () => {
    await storage.learnFromSend({ text: "a", at: 1 }, "b");
    expect((await storage.getStats()).edits).toHaveLength(1);
    await storage.forgetStyle();
    const stats = await storage.getStats();
    expect(stats).toMatchObject({ ...DEFAULT_STATS, since: stats.since });
    const old = chat([...texts, ...more].map((t) => ["me", t]));
    expect(learnStyle([old], { since: stats.since })).toBeNull();
  });

  it("remembers more rewrites, and shows the AI the ones in this language", async () => {
    for (let i = 0; i < 45; i++)
      await storage.learnFromSend(
        { text: `see you ${i}`, at: 1 },
        `later ${i}`,
      );
    await storage.learnFromSend({ text: "كيف حالك اليوم", at: 1 }, "وش اخبارك");
    expect((await storage.getStats()).edits).toHaveLength(40);
    const arabic = await voiceSystem("", { lang: "ar", dialect: "gulf" });
    expect(arabic).toContain("وش اخبارك");
    expect(arabic).not.toContain("later 44");
    const english = await voiceSystem("", { lang: "en" });
    expect(english).toContain("later 44");
    expect(english).not.toContain("later 30");
  });
});
