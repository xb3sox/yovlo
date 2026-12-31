import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";

import { draftFor } from "./ai";
import {
  autoDraftTick,
  autoText,
  nextAutoChat,
  waitsForCare,
  waitsForPlan,
} from "./auto-draft";
import { checkDone } from "./checked.fake";
import { dateReady, dateReadiness, memoryPrompt } from "./learn";
import { MAX_SYSTEM, chatResult } from "./llm";
import { isTender, nextStep } from "./stage";
import { MODES, storage, toSnapshot } from "./storage";
import { isRepeat } from "./topic";

import type * as Llm from "./llm";
import type { Need } from "./stage";
import type { Conversation } from "./storage";

vi.mock("./secrets", () => import("./secrets.fake"));
vi.mock("./llm", async (original) => ({
  ...(await original<typeof Llm>()),
  chatResult: vi.fn<typeof Llm.chatResult>(),
}));

type Line = ["me" | "them", string];
const chat = (...lines: Line[]): Conversation => ({
  matchId: "m1",
  name: "Lea",
  messages: lines.map(([role, content]) => ({ role, content })),
  // Notes up to date: the only AI call is the draft.
  insight: {
    summary: "",
    interests: [],
    vibe: "",
    dateIdeas: [],
    redFlags: [],
    messages: lines.length,
    at: 0,
  },
  triage: { category: "needs_reply", reason: "", at: 0 },
  updatedAt: Date.now(),
});
/** Lively enough for an invitation. */
const lively = (last = "so what do you do for fun, apart from the tower?") =>
  chat(
    ["them", "I just moved and my couch is still in a box"],
    ["me", "so what do you sit on"],
    ["them", "a tower of books, very stable"],
    ["me", "the best kind of chair"],
    ["them", "it fell over during a call yesterday"],
    ["me", "please tell me the camera was on"],
    ["them", "it was, my boss saw everything"],
    ["me", "that is a promotion right there"],
    ["them", last],
  );

const say = (...answers: unknown[]) => {
  for (const answer of answers)
    vi.mocked(chatResult).mockResolvedValueOnce({
      text: typeof answer === "string" ? answer : JSON.stringify(answer),
    });
};
const asked = (call = 0) => vi.mocked(chatResult).mock.calls[call]![0];
const three = (c: Conversation, mode?: Parameters<typeof draftFor>[1]) =>
  draftFor(c, mode, undefined, true);
const save = (...list: Conversation[]) =>
  storage.updateConversations(() => list);
const saved = async () => (await storage.getConversations())[0]!;
const grow = (c: Conversation, more: number): Conversation => ({
  ...c,
  messages: [
    ...c.messages,
    ...Array.from({ length: more }, (_, i) => ({
      role: i % 2 ? ("them" as const) : ("me" as const),
      content: i % 2 ? "ha, and what about yours then?" : "mine is a long one",
    })),
  ],
});

beforeEach(async () => {
  fakeBrowser.reset();
  vi.mocked(chatResult).mockReset().mockResolvedValue({ text: "" });
  vi.stubGlobal("document", { hidden: false });
  await storage.setAutoRegion(true);
  await storage.setSettings({ locale: "en" });
});

describe("an invitation", () => {
  it("is offered once, then the chat goes on for a while", async () => {
    const c = lively();
    expect(dateReady(c)).toBe(true);
    await save(c);
    await storage.setDraft("m1", "coffee this week?", 9, { kind: "date" });
    const after = await saved();
    expect(dateReadiness(after)).toBe("asked");
    // Not taken: the next replies are ordinary ones, "New reply" too.
    expect(dateReady(grow(after, 4))).toBe(false);
    expect(dateReady(grow(after, 6))).toBe(true);
    // It still leads the list while it waits.
    expect(nextStep(after)).toBe("askOut");

    say("a couch in a box counts as furniture where I come from");
    expect((await three(after)).kind).toBeUndefined();
    expect(asked().system).not.toContain("suggests meeting");
  });

  it("an ordinary reply doesn't put it off", async () => {
    await save(lively());
    await storage.setDraft("m1", "my couch is a chair", 9);
    expect(dateReady(await saved())).toBe(true);
  });

  it.each<[Need | "", string | undefined]>([
    ["answer", "date"],
    ["change", "date"],
    ["cheer", "date"],
    ["", undefined],
    ["comfort", undefined],
    ["space", undefined],
    ["sorry", undefined],
    ["bye", undefined],
  ])("gives way to what they need: %s", async (need, kind) => {
    const text = "that sounds like a lot for one week";
    say({ meaning: "", need, options: [text] });
    const draft = await three(lively("long week. nobody at work listens"));
    expect(asked().system).toContain("suggests meeting");
    expect(asked().system).toContain("Suggest it only for");
    expect(draft).toMatchObject({ text, need: need || undefined });
    expect(draft.kind).toBe(kind);
  });

  it.each([
    ["oh no, I'm so sorry about your dog", undefined],
    ["coffee on saturday?", "date"],
  ])(
    "is one only when it says so, if the AI doesn't: %s",
    async (text, kind) => {
      // Three nobody can read, then one as plain text.
      say("sure, here you go", text);
      expect(await three(lively())).toMatchObject({ text, kind });
    },
  );

  it("nor is their number asked for at such a moment", async () => {
    const c = lively("long week. my dog is really sick");
    const text = "poor thing. want to swap numbers and talk?";
    say(
      { need: "comfort", message: "poor thing" },
      { need: "comfort", message: text },
    );
    const byItself = () =>
      draftFor(c, "number", undefined, false, undefined, false, true);
    expect((await byItself()).kind).toBeUndefined();
    expect(asked().prompt).not.toContain("ask for their phone number");
    // It asked all the same: counted as what it is.
    expect(await byItself()).toMatchObject({ need: "comfort", kind: "number" });
    // The user's own tap: they decided.
    say({ options: ["what's your number?"] });
    await three(c, "number");
    expect(asked(2).prompt).toContain("In it, ask for their phone number");
  });

  it("the user asked for stays one", async () => {
    say({ options: ["coffee on saturday?"], need: "comfort" });
    const draft = await three(lively(), "date");
    expect(asked().system).not.toContain("Decide what they need");
    expect(draft.kind).toBe("date");
  });
});

describe("what they need", () => {
  it("is decided before the reply is written, on every path", async () => {
    const c = chat(["me", "how was it?"], ["them", "it was fine"]);
    const message = "fine as in never again?";
    say({ options: [message] }, { message, meeting: "no" }, { message });
    await three(c);
    await draftFor(c, "auto", undefined, false, undefined, true, true);
    await draftFor(c, "auto", undefined, false, undefined, false, true);
    for (const call of [0, 1, 2]) {
      const { system, prompt } = asked(call);
      expect(system).toContain("Decide what they need from this reply");
      expect(system.indexOf('"need"')).toBeGreaterThan(0);
      expect(system.indexOf('"need"')).toBeLessThan(
        system.search(/"(options|message)", /),
      );
      expect(prompt).toContain("if this topic is used up");
    }
  });

  it("a no still gets their question answered, a goodbye a warm one", async () => {
    await three(lively());
    const lineOf = (need: Need) =>
      asked()
        .system.split("\n")
        .find((line) => line.startsWith(`- ${need}:`));
    expect(lineOf("space")).toContain("answer whatever else they said");
    expect(lineOf("bye")).toContain("Say it back warmly");
  });

  it("is not asked for when nothing of theirs waits for an answer", async () => {
    say({ options: ["hey"] }, { options: ["the loaf has a name, right?"] });
    await three(chat());
    await three(chat(["them", "I bake bread"], ["me", "what kind?"]));
    const { system, prompt } = asked(1);
    expect(asked().system).not.toContain('"need"');
    expect(system).not.toContain('"need"');
    expect(system).toContain("follows the user's own last one");
    expect(system).not.toContain("Answer what they said first");
    expect(prompt).not.toContain("used up");
  });

  it.each<[Need, string | null]>([
    ["change", "change"],
    ["comfort", "comfort"],
    ["answer", "common"],
  ])("shows as the next step: %s", async (need, step) => {
    const c = chat(["me", "how was it?"], ["them", "it was fine"]);
    const text = "and the couch, is it out of the box yet?";
    say({ meaning: "", need, options: [text] });
    await save(c);
    const { text: written, ...rest } = await three(c);
    await storage.setDraft("m1", written, 2, { need: rest.need });
    expect(nextStep(await saved())).toBe(step);
  });

  it("an unknown word is no answer", async () => {
    const text = "a tower of books is a lifestyle";
    say({ meaning: "", need: "flirt", options: [text] });
    expect((await three(lively())).need).toBeUndefined();
  });

  it.each([
    [`meaning: they are tired\nneed: comfort\nmessage: that sounds rough`],
    [`{"meaning": "tired", "need": "comfort", "message": "that sounds rough"`],
    [`"need": "comfort", "message": "that sounds rough"`],
    [`**need**: **comfort**\nmessage: that sounds rough\n\n(kept it short)`],
  ])("is never shown as the message: %s", async (raw) => {
    say(raw);
    const c = lively("today was a lot");
    expect(
      await draftFor(c, "auto", undefined, false, undefined, false, true),
    ).toMatchObject({
      text: "that sounds rough",
      need: "comfort",
      kind: undefined,
    });
    // Nor when three nobody can read are followed by this one.
    say("sure, here you go", raw);
    expect((await three(c)).text).toBe("that sounds rough");
  });

  it("an answer cut off in the middle is no reply", async () => {
    say(
      `{"meaning": "tired", "need": "comfort", "message": "that sounds rough, do you`,
    );
    const c = chat(["them", "today was a lot"]);
    expect(
      (await draftFor(c, "auto", undefined, false, undefined, false, true))
        .text,
    ).toBe("");
  });

  it("never makes the instructions too long, in Arabic too", async () => {
    await storage.setSettings({ locale: "ar" });
    const past = "كلام طويل بأسلوبي أنا وما أحب الاختصار أبد ".repeat(12);
    await save({
      ...chat(...Array.from({ length: 60 }, (): Line => ["me", past])),
      matchId: "m2",
    });
    const c = lively("وش تسوي بوقت فراغك غير القراءة؟");
    c.messages = c.messages.map((m) => ({ ...m, content: `${m.content} وش` }));
    c.draft = {
      text: past,
      at: 1,
      options: [past, `${past}١`, `${past}٢`],
      past: [`${past}٣`],
    };
    await three(c);
    const { system } = asked();
    expect(system).toContain("suggests meeting");
    expect(system.length).toBeLessThanOrEqual(MAX_SYSTEM);
    expect(system).toContain('"need"');
  });
});

describe("Autopilot", () => {
  const autopilot = { actions: MODES.autopilot, autoTo: "both" } as const;
  const TEXT = "that sounds like a lot, how are you holding up";
  const written = async (
    need: string,
    { meeting = "no", theirs = "today was a lot" } = {},
  ) => {
    say({ meaning: "m", need, message: TEXT, meeting });
    await storage.setSettings({ actions: MODES.autopilot });
    await checkDone();
    await save(chat(["me", "hey"], ["them", theirs]));
    await autoDraftTick();
    return saved();
  };

  it("sends an ordinary reply after it decided", async () => {
    const c = await written("answer");
    expect(c.draft).toMatchObject({ text: TEXT, need: "answer" });
    expect(autoText(c, autopilot, false, false)).toBe(TEXT);
    expect(waitsForCare(c, autopilot)).toBe(false);
  });

  it.each(["comfort", "space", "sorry"])(
    "writes but leaves the sending to the user: %s",
    async (need) => {
      const c = await written(need);
      expect(c.draft).toMatchObject({ text: TEXT, need });
      expect(autoText(c, autopilot, false, false)).toBeNull();
      expect(nextAutoChat([c], autopilot, [])).toBeNull();
      expect(waitsForCare(c, autopilot)).toBe(true);
      expect(waitsForPlan(c, autopilot)).toBe(false);
      // Nothing was going to send it: nothing to explain.
      const ask = { ...autopilot, actions: MODES.copilot };
      expect(waitsForCare(c, ask)).toBe(false);
    },
  );

  it.each(["support", "مواساة", ""])(
    "doesn't send when it can't tell what they need: %j",
    async (need) => {
      const c = await written(need);
      expect(c.draft?.text).toBe(TEXT);
      expect(autoText(c, autopilot, false, false)).toBeNull();
      expect(waitsForPlan(c, autopilot)).toBe(true);
    },
  );

  it("sends in Arabic too, once their gender is settled", async () => {
    const text = "اي والله، وش اكثر شي تعبك اليوم؟";
    say({
      gender: "woman",
      meaning: "m",
      topic: "t, 1",
      need: "answer",
      message: text,
      meeting: "no",
    });
    await storage.setSettings({ actions: MODES.autopilot });
    await checkDone();
    await save(chat(["me", "كيف يومك"], ["them", "كان طويل مرة وتعبت"]));
    await autoDraftTick();
    expect(asked().system).toContain('"gender"');
    expect(autoText(await saved(), autopilot, false, false)).toBe(text);
  });

  // A plan in the air changes nothing: the moment is why it waits.
  it.each([
    ["yes", "they had a rough week"],
    ["no", "maybe later, I'm not ready to meet yet"],
  ])("says so too with meeting %j after %j", async (meeting, theirs) => {
    const c = await written("space", { meeting, theirs });
    expect(autoText(c, autopilot, false, false)).toBeNull();
    expect(waitsForCare(c, autopilot)).toBe(true);
    expect(waitsForPlan(c, autopilot)).toBe(false);
  });

  it.each([
    ["answer", "comfort"],
    ["comfort", "answer"],
  ])("care seen in either try stays: %s, then %s", async (first, second) => {
    // What the user said before, so it asks once more.
    say({ meaning: "m", need: first, message: "hey", meeting: "no" });
    const c = await written(second);
    expect(chatResult).toHaveBeenCalledTimes(2);
    expect(c.draft).toMatchObject({ text: TEXT, need: "comfort" });
    expect(autoText(c, autopilot, false, false)).toBeNull();
  });

  it("keeps what it saw on this device", async () => {
    const c = await written("comfort");
    await storage.setDraft("m1", TEXT, 2, { kind: "number", need: "comfort" });
    const out = JSON.stringify([
      toSnapshot(null, [c, await saved()], []),
      toSnapshot(null, [{ ...c, offeredAt: 2 }], []),
    ]);
    expect(out).not.toMatch(/need|comfort|offered|draft/);
  });
});

describe("a new reply", () => {
  const c = chat(["me", "how was it?"], ["them", "it was fine"]);
  const SEEN = "fine as in good, or fine as in never again?";
  const FRESH = "so is the couch out of the box yet?";
  const waiting = {
    ...c,
    draft: { text: SEEN, at: 1, options: [SEEN, "a solid six out of ten"] },
  };

  it("is told what was offered already", async () => {
    say({ need: "change", options: [FRESH] });
    expect((await three(waiting)).text).toBe(FRESH);
    expect(asked().system).toContain("Already offered to the user");
    expect(asked().system).toContain(`- ${SEEN}`);
  });

  it("is never one they have seen, not even among the others", async () => {
    const OTHER = "ok, a story in four words. what went wrong?";
    say({ need: "change", options: [SEEN, FRESH, OTHER] });
    expect(await three(waiting)).toMatchObject({
      text: FRESH,
      options: [FRESH, OTHER],
    });
  });

  it("is none when the AI has nothing new, however often it is asked", async () => {
    say({ need: "answer", options: [SEEN] }, SEEN, SEEN);
    expect(await three(waiting)).toMatchObject({
      text: "",
      error: "unusable",
      options: undefined,
    });
  });

  it("goes by what the better try saw", async () => {
    say(
      { meaning: "m", need: "answer", message: "how was it?" },
      { meaning: "m", need: "change", message: FRESH },
    );
    expect(
      await draftFor(c, "auto", undefined, false, undefined, false, true),
    ).toMatchObject({ text: FRESH, need: "change" });
  });

  it("keeps both halves of a reply in two lines", async () => {
    const lines = "ok coffee is settled\nso how did the move go?";
    const whole = "ok coffee is settled. so how did the move go?";
    // By itself too, and with a line break JSON doesn't allow.
    say(
      { options: [lines] },
      { need: "change", message: lines },
      `{"need": "change", "message": "${lines}"}`,
    );
    expect((await three(c)).text).toBe(whole);
    const byItself = () =>
      draftFor(c, "auto", undefined, false, undefined, false, true);
    expect((await byItself()).text).toBe(whole);
    expect((await byItself()).text).toBe(whole);
  });
});

describe("this chat's own lines", () => {
  const line = "do you take your coffee iced or hot?";
  const here = chat(["me", line], ["them", "iced, always"]);
  const other = {
    ...chat(
      ["me", "my plants have a better social life than me"],
      ["them", "haha mine too"],
    ),
    matchId: "m2",
  };

  it("are not shown back as examples from other chats", () => {
    expect(memoryPrompt([here, other], "en")).toContain(line);
    const prompt = memoryPrompt([here, other], "en", { except: "m1" });
    expect(prompt).not.toContain(line);
    expect(prompt).toContain("my plants have a better social life");
  });

  it("nor when it is the only one", () => {
    expect(memoryPrompt([here], "en", { except: "m1" })).not.toContain(line);
  });

  it("nor do their words come back as the user's favourites", async () => {
    const mine = [
      "hot or iced coffee?",
      "coffee in summer?",
      "milk in coffee?",
    ];
    const c = chat(
      ...mine.flatMap((m): Line[] => [
        ["me", m],
        ["them", "yes"],
      ]),
    );
    const others = ["one", "two", "three"].map((id) => ({
      ...chat(["me", "my plants have a better life than me"], ["them", "ha"]),
      matchId: id,
    }));
    const prompt = memoryPrompt([c, ...others], "en", { except: "m1" });
    expect(prompt).toContain("often uses");
    expect(prompt).not.toContain("coffee");
  });

  it("are left out of its own drafts", async () => {
    await save(here, other);
    await three(here);
    expect(asked().system).not.toContain(line);
    expect(asked().system).toContain("my plants have a better social life");
  });
});

describe("going over the same thing again", () => {
  it.each<[string[], string, string]>([
    [["oat milk or regular", "even in summer?"], "yes", "oat milk in summer?"],
    [["what did you love about paris", "the food?"], "ha", "paris food then?"],
    [["قهوة حارة ولا باردة؟"], "ايه", "يعني القهوة الباردة احسن؟"],
  ])("%j, then %j: %j", (mine, theirs, draft) => {
    const lines = mine.map((text): Line => ["me", text]);
    const c = chat(...lines, ["them", theirs]);
    expect(isRepeat(draft, c)).toBe(true);
  });

  it.each<[string[], string, string]>([
    // They brought the words back: this answers them.
    [["oat milk or regular"], "oat milk, always", "oat milk people run cafes"],
    [["how was the hike"], "long", "is the couch out of its box yet?"],
    [["كيف كانت الطلعة"], "طويلة", "وش صار على الكنب الجديد؟"],
    [["you're a cat person"], "nope", "ok last guess, you're a plant person"],
  ])("%j, then %j: not %j", (mine, theirs, draft) => {
    const lines = mine.map((text): Line => ["me", text]);
    expect(isRepeat(draft, chat(...lines, ["them", theirs]))).toBe(false);
  });

  // Small words it doesn't know look like a topic there.
  it("is not looked for in other languages", async () => {
    const text = "20 km y sigues viva. yo me rindo en los dos primeros";
    const c = chat(
      ["them", "hola, qué tal el día?"],
      ["me", "yo tengo dos hermanos, y los dos son más altos que yo"],
      ["them", "jaja qué mal. yo hoy caminé 20 km sola"],
    );
    say({ need: "answer", message: text });
    expect(
      (await draftFor(c, "auto", undefined, false, undefined, false, true))
        .text,
    ).toBe(text);
    expect(chatResult).toHaveBeenCalledTimes(1);
  });

  it("gets one better try", async () => {
    const c = chat(["me", "oat milk or regular, in summer?"], ["them", "yes"]);
    const better = "bold answer to an or question";
    say("oat milk in summer is a yes then", better);
    const byItself = () =>
      draftFor(c, "auto", undefined, false, undefined, false, true);
    expect((await byItself()).text).toBe(better);
    expect(asked(1).system).toContain("goes over what the user just said");
  });
});

it("only a hard or touchy moment is left to the user", () => {
  expect(["comfort", "space", "sorry"].every((n) => isTender(n as Need))).toBe(
    true,
  );
  expect(isTender("cheer")).toBe(false);
  expect(isTender()).toBe(false);
});
