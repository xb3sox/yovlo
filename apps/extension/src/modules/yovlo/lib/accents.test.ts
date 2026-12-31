import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { storage as browserStorage } from "wxt/utils/storage";

import {
  accentForAi,
  isOldAccent,
  readAccents,
  spokenLanguage,
  suggestAccent,
  withAccent,
} from "./accents";
import { voiceSystem } from "./ai";
import { wrongLanguage } from "./language";
import { learnStyle, memoryPrompt } from "./learn";
import { MAX_SYSTEM } from "./llm";
import {
  DEFAULT_SETTINGS,
  DEFAULT_STATS,
  KEYS,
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

const into = (accent: string) =>
  ({ lang: "en", accent, isOther: true }) as const;

describe("spokenLanguage", () => {
  const settings = { locale: "en" as const, accents: ["ar-SA", "en-GB"] };

  it("writes the user's accent, whatever dialect the match writes", async () => {
    expect(spokenLanguage(EGYPTIAN, settings)).toEqual({
      lang: "ar",
      accent: "ar-SA",
      dialect: "gulf",
    });
  });

  it("follows the match's dialect when no accent was picked", async () => {
    expect(spokenLanguage(EGYPTIAN, { locale: "en", accents: [] })).toEqual({
      lang: "ar",
      dialect: "egyptian",
    });
  });

  it("lets one chat use another accent", async () => {
    const c = { ...EGYPTIAN, accent: "ar-EG" };
    expect(spokenLanguage(c, settings).accent).toBe("ar-EG");
  });

  it("answers in the match's language, not in the first one listed", async () => {
    const c = chat([["them", "how was your weekend?"]]);
    expect(spokenLanguage(c, settings)).toEqual({
      lang: "en",
      accent: "en-GB",
    });
  });

  it("takes the user's accent for another language, else follows it", () => {
    const c = chat([["them", "Salut, tu fais quoi de beau ce soir ?"]]);
    const accents = ["ar-SA", "fr-CA"];
    expect(spokenLanguage(c, { locale: "en", accents })).toMatchObject({
      accent: "fr-CA",
      isOther: true,
    });
    expect(spokenLanguage(c, { locale: "en", accents: [] }).accent).toBe("fr");
  });

  it("follows a match who goes back to English", () => {
    const c = chat([
      ["them", "coucou ! tu fais quoi ce soir ?"],
      ["them", "sorry, what are you doing tonight?"],
    ]);
    expect(spokenLanguage(c, settings).lang).toBe("en");
    expect(spokenLanguage(c, settings).isOther).toBeUndefined();
  });

  it.each([
    ["fr", "coucou ! tu fais quoi ce soir ? je regarde une série"],
    ["de", "ich komme gerade nach Hause und bin total müde"],
    ["pt", "oi tudo bem? eu tô vendo um filme agora"],
    ["it", "ciao! sto guardando un film con il mio gatto"],
    ["tr", "ne yapıyorsun bu akşam, ben evdeyim"],
    ["nl", "ik kijk een film met mijn kat, en jij?"],
    ["pl", "cześć, co dziś robisz? ja nie mam planów"],
    ["sv", "hej! vad gör du ikväll? jag är hemma och kollar på film"],
    ["ru", "привет, как дела? что делаешь сегодня вечером"],
    ["uk", "привіт, як справи? що робиш сьогодні"],
    ["fa", "سلام خوبی؟ امشب چیکار می‌کنی؟"],
    ["ja", "今日は何してるの？"],
    ["zh", "你今天晚上做什么"],
    ["ko", "오늘 저녁에 뭐해?"],
  ])("knows %s", (language, text) => {
    const c = chat([["them", text]]);
    expect(spokenLanguage(c, settings).accent).toBe(language);
  });

  it.each([
    "lol same tbh nm just chillin wbu",
    "gym then netflix then sleep",
    "haha fr fr no cap that slaps",
    "tacos or sushi tho",
    "Berlin! Moved from Lisbon last summer",
    "just landed in Paris bonjour haha",
    "how far is it from the van der Berg place, is it warm",
    "I was in die hard mode lol ¯\\_(ツ)_/¯",
    "jajaja que risa contigo, me encanta",
    "pues nada aqui viendo una peli y tu",
    "soy de Medellin pero vivo en Madrid",
    "me gusta bailar salsa y comer rico",
    "vale, mañana te digo algo entonces",
    "holaa guapo como va el finde, tudo bien?",
    "shu 3am ta3mel halla2 habibi",
    "ana kaman ju3ana ktir wallah",
    "kifak enta mnih hamdillah",
    "ابي اطلع شوي بس تعبانه مره",
    "شو عم تعمل هلق انا جوعانة كتير",
    "گلت لج چان زين، شلونك",
    "كيف يعني",
    // Arabic typed on a Persian keyboard.
    "السلام علیکم",
    "شلونک",
    "هلا والله کیفک",
    "call me کیان",
    // Slang that happens to be other languages' words.
    "oi um you free?",
    "free mon plus thurs",
    "you dig bra?",
    "who dat, wat",
    "che con quien vas?",
    "di ma helwa",
    "ma di 7aga 3adia",
    "hoe was that a weekend",
    "che, va con papas?",
    "is the van gogh museum where we met?",
  ])("does not take this for another language: %s", (text) => {
    const c = chat([["them", text]]);
    expect(spokenLanguage(c, settings).isOther).toBeUndefined();
  });

  it.each(["كيفك شو عم تعمل", "hola guapa, que haces hoy"])(
    "follows the latest message, not the French before it: %s",
    (text) => {
      const c = chat([
        ["them", "coucou tu fais quoi ce soir"],
        ["them", text],
      ]);
      expect(spokenLanguage(c, settings).isOther).toBeUndefined();
    },
  );

  it("needs less to know a language the user writes", () => {
    const c = chat([["them", "salut, demain ?"]]);
    const accents = ["fr-FR"];
    expect(spokenLanguage(c, settings).isOther).toBeUndefined();
    expect(spokenLanguage(c, { locale: "en", accents }).accent).toBe("fr-FR");
  });

  it("accepts good drafts that share words with English", () => {
    for (const text of ["was machst du so am Wochenende?", "das war so cool"])
      expect(wrongLanguage(text, into("de"))).toBe(false);
    expect(wrongLanguage("hoe was je weekend?", into("nl"))).toBe(false);
    expect(wrongLanguage("وش تسوي الليلة يا قمر", into("fa"))).toBe(true);
    expect(wrongLanguage("امشب چیکار می‌کنی؟", into("fa"))).toBe(false);
    expect(wrongLanguage("hola guapa, que haces hoy?", into("pt"))).toBe(true);
  });

  it.each([
    ["nl", "how was your weekend? what are you up to"],
    ["de", "that was so good haha"],
    ["it", "come over tonight, what are you up to"],
    ["fr", "what are you up to? plus how was dinner"],
    ["fr", "jaja y tu que haces hoy?"],
    ["pt", "hola guapa, como estas? que haces hoy"],
    ["fa", "hey what are you doing tonight?"],
    ["fa", "شو عم تعمل هلق"],
    ["fa", "شلونک اليوم"],
  ])("rejects a draft that is not %s: %s", (accent, text) => {
    expect(wrongLanguage(text, into(accent))).toBe(true);
  });

  it.each([
    ["it", "me lo dici tu"],
    ["it", "te lo dico dopo"],
    ["pt", "que tal amanhã?"],
    ["pt", "te conto amanhã, vamos?"],
    ["pt", "vamos tomar algo?"],
    ["nl", "hey hoe is het?"],
    ["fa", "سلام چطوری؟"],
    ["ur", "تم کیا کر رہے ہو"],
  ])("accepts a draft in %s: %s", (accent, text) => {
    expect(wrongLanguage(text, into(accent))).toBe(false);
  });

  it.each([
    ["fa-IR", "سلام چطوری؟"],
    ["fa-IR", "فیلم دوست داری؟"],
    ["fa-IR", "امشب بریم سینما؟"],
    ["ur-PK", "کیا حال ہے؟"],
    ["ur-PK", "تم کیا کر رہے ہو"],
  ])("answers in the user's %s: %s", (accent, text) => {
    const accents = ["ar-SA", accent];
    const c = chat([["them", text]]);
    expect(spokenLanguage(c, { locale: "en", accents }).accent).toBe(accent);
  });

  it.each(["شلونک", "السلام علیکم", "هلا والله کیفک", "كيف حالك"])(
    "keeps Arabic Arabic beside Persian: %s",
    (text) => {
      const accents = ["ar-SA", "fa-IR"];
      const c = chat([["them", text]]);
      expect(spokenLanguage(c, { locale: "en", accents }).accent).toBe("ar-SA");
    },
  );

  it.each([
    ["yalla habibi", "ich bin noch nicht zu Hause", "de-DE"],
    ["je sais pas trop mais toi", "I'm at work", "en-GB"],
    ["je sais pas trop mais toi", "sorry my french sucks, english?", "en-GB"],
    ["je sais pas trop mais toi", "ok haha", "fr-FR"],
  ])("follows the latest message: %s / %s", (before, now, accent) => {
    const accents = ["en-GB", "de-DE", "fr-FR"];
    const c = chat([
      ["them", before],
      ["them", now],
    ]);
    expect(spokenLanguage(c, { locale: "en", accents }).accent).toBe(accent);
  });

  it("catches a draft in the wrong language there too", () => {
    const c = chat([["them", "coucou ! tu fais quoi ce soir ?"]]);
    const french = spokenLanguage(c, settings);
    expect(wrongLanguage("what are you up to tonight?", french)).toBe(true);
    expect(wrongLanguage("وش تسوي الليلة", french)).toBe(true);
    expect(wrongLanguage("haha et toi alors", french)).toBe(false);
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
      spokenLanguage(EGYPTIAN, await storage.getSettings()),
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

describe("after the user starts over or edits the list", () => {
  it("does not take a later message for the opener", () => {
    const c: Conversation = {
      ...chat([]),
      messages: [
        { role: "me", content: "old first line here", sentAt: at(1) },
        { role: "them", content: "hey", sentAt: at(2) },
        { role: "me", content: "the salmon one is great", sentAt: at(9) },
        { role: "them", content: "agreed", sentAt: at(10) },
      ],
    };
    const since = Date.parse(at(5));
    expect(memoryPrompt([c], "en", { since })).not.toContain("salmon");
    expect(memoryPrompt([c], "en")).toContain("old first line here");
  });

  it("learns German as German, short texts included, not as English", () => {
    const others = ["de", "it"];
    const german = chat(
      [
        "ich komme gerade nach Hause",
        "nicht schlecht, das klingt gut",
        "was machst du denn morgen",
        "das war ein langer Tag",
        "super",
      ].map((text) => ["me", text] as ["me", string]),
    );
    expect(learnStyle([german], { lang: "en", others })).toBeNull();
    expect(learnStyle([german], { lang: "it", others })).toBeNull();
    expect(learnStyle([german], { lang: "de", others })?.sample).toBe(5);
  });

  it("learns Persian as Persian, Arabizi never as Italian", () => {
    const mine = (texts: string[]) => [
      chat(texts.map((text) => ["me", text] as ["me", string])),
    ];
    const persian = mine([
      "سلام چطوری؟",
      "فیلم دوست داری؟",
      "امشب بریم سینما؟",
      "کجایی؟",
      "چه خبر؟",
    ]);
    const others = ["fa", "it"];
    expect(learnStyle(persian, { lang: "ar", others })).toBeNull();
    expect(learnStyle(persian, { lang: "fa", others })?.sample).toBe(5);
    const arabizi = mine([
      "ma di helwa",
      "ma tensa di",
      "tab di ma",
      "di helwa awi",
      "ma badi rou7",
    ]);
    expect(learnStyle(arabizi, { lang: "it", others })).toBeNull();
  });

  it("keeps a short German opener out of the English prompt", () => {
    const german = chat([
      ["me", "Grüße aus Köln"],
      ["them", "ich komme auch von hier, wie geht's?"],
      ["me", "ich bin gerade nicht da"],
    ]);
    const others = ["de"];
    expect(memoryPrompt([german], "en", { others })).not.toContain("Köln");
    expect(memoryPrompt([german], "de", { others })).toContain("Köln");
  });

  it("changes nothing for someone who added no language", () => {
    const arabizi = chat(
      [
        "ma badi rou7",
        "di helwa awi",
        "tab yalla",
        "ma di 7aga 3adia",
        "da ben 3ammi",
        "ma tensa di",
      ].map((text) => ["me", text] as ["me", string]),
    );
    expect(learnStyle([arabizi], { lang: "en" })?.sample).toBe(6);
    const arabic = chat(
      ["شلونک", "شکو ماکو", "صباح الخیر", "هلا والله", "تمام"].map(
        (text) => ["me", text] as ["me", string],
      ),
    );
    expect(learnStyle([arabic], { lang: "ar" })?.sample).toBe(5);
  });

  it("drops a chat's pick once Arabic is off the list", async () => {
    const c = { ...EGYPTIAN, accent: "ar-EG" };
    const { accent } = spokenLanguage(c, { locale: "en", accents: [] });
    expect(accent).toBeUndefined();
  });

  it("knows a waiting draft in the old accent", () => {
    const text = "ازيك عامل ايه دلوقتي؟";
    expect(isOldAccent(text, ["ar-KW"])).toBe(true);
    expect(isOldAccent(text, ["ar-EG"])).toBe(false);
    expect(isOldAccent(text, ["en-GB"])).toBe(false);
    // No dialect words are known for Sudan: nothing to go by.
    expect(isOldAccent(text, ["ar-SD"])).toBe(false);
  });
});

const long = (i: number) => `${i} ${"word ".repeat(150)}`;

it("keeps every rule when what was learned is long", async () => {
  await storage.setSettings({ styleNotes: "n".repeat(500) });
  await browserStorage.setItem(`local:${KEYS.stats}`, {
    disliked: Array.from({ length: 9 }, (_, i) => long(i)),
    edits: Array.from({ length: 9 }, (_, i) => ({
      from: long(i),
      to: long(i),
    })),
  });
  const system = await voiceSystem("THE LAST RULE", { lang: "en" });
  expect(system.length).toBeLessThanOrEqual(MAX_SYSTEM);
  expect(system.endsWith("THE LAST RULE")).toBe(true);
  expect(system).toContain("n".repeat(500));
});
