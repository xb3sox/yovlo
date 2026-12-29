import { describe, expect, it } from "vitest";

import { withTriage } from "./analyze";
import { actionFor, autoText, needsInsight } from "./auto-draft";
import { clearedKey } from "./meetup";
import { DEFAULT_SETTINGS } from "./storage";
import { mergeList, mergeThread } from "./tinder-sync";
import { yourTurn } from "./your-turn";

import type { Conversation, Settings } from "./storage";

const DAY = 86_400_000;

const line = (content: string) => ({
  id: content,
  role: "them" as const,
  content,
});

/** A chat that Autopilot would answer, ending with these messages. */
const chat = (
  said: [role: "me" | "them", content: string][],
  rest: Partial<Conversation> = {},
) => {
  const c = withTriage({
    matchId: "sara",
    name: "Sara",
    updatedAt: Date.now(),
    messages: [
      { id: "a", role: "them", content: "hey" },
      { id: "b", role: "me", content: "hey, how is it going" },
      ...said.map(([role, content], i) => ({ id: `${i}`, role, content })),
    ],
    ...rest,
  });
  const text = "nice, what music do you like?";
  return { ...c, draft: { text, at: 1, cleared: clearedKey(c, text) } };
};

const auto: Pick<Settings, "actions" | "autoTo"> = {
  actions: {
    ...DEFAULT_SETTINGS.actions,
    chat: "auto",
    followUp: "auto",
    askOut: "ask",
  },
  autoTo: "both",
};
const sends = (c: Conversation) => autoText(c, auto, false, false) !== null;

describe("Autopilot leaves these to the user", () => {
  it.each([
    "Please stop messaging me",
    "don't text me again",
    "Don’t message me",
    "can you stop texting me",
    "I want to stop talking to you",
    "if you don't stop texting me I'll report you",
    "I told you not to text me",
    "leave me alone",
    "I'm not interested, sorry",
    "ما ابي اكمل، لا تراسلني",
    "لا ترسل لي",
    "مو مهتمة",
    "اتركني بحالي",
    "no me escribas más",
    "no me interesa, gracias",
  ])("asked to stop: %s", (text) => {
    const c = chat([["them", text]]);
    expect(yourTurn(c)).toBe("stop");
    expect(sends(c)).toBe(false);
    expect(actionFor(c)).toBeNull(); // nothing is drafted either
  });

  it("a stop holds for good: no later reply, and no follow-up", () => {
    const later = chat([
      ["them", "please stop messaging me"],
      ["me", "ok, sorry"],
      ["them", "thanks"],
    ]);
    expect(sends(later)).toBe(false);
    const old = new Date(Date.now() - 5 * DAY).toISOString();
    const quiet = withTriage({
      ...later,
      messages: later.messages.map((m, i) => ({
        ...m,
        role: i === later.messages.length - 1 ? "me" : m.role,
        sentAt: old,
      })),
    });
    expect(quiet.triage?.category).toBe("stale");
    expect(actionFor(quiet)).toBeNull();
  });

  it.each([
    "Are you a bot?",
    "r u real",
    "is this chatgpt lol",
    "انت بوت؟",
    "انتي حقيقية ولا ذكاء اصطناعي",
    "أنت روبوت؟",
    "eres un bot?",
    "My dad died yesterday",
    "I'm at the hospital with my mom",
    "جدتي توفت امس",
  ])("needs the user's own words: %s", (text) => {
    const c = chat([["them", text]]);
    expect(yourTurn(c)).toBe("personal");
    expect(sends(c)).toBe(false);
  });

  it("goes on once the user answered it", () => {
    const c = chat([
      ["them", "are you a bot?"],
      ["me", "haha, I do use an app for help"],
      ["them", "fair enough, what do you do?"],
    ]);
    expect(yourTurn(c)).toBeNull();
    expect(sends(c)).toBe(true);
  });

  it.each([
    "I love coffee, iced or hot?",
    "not interested in football at all, you?",
    "I work at a robotics lab",
    "that movie was real good",
    "I can't stop laughing",
    "Don't stop texting me",
    "I can’t stop talking to you",
    "why did you stop texting me?",
    "you don't text me anymore",
    "nunca deja de hablar",
    "مو مهتم بالكورة",
    "ما ابي اتكلم عن الشغل",
    "احب القهوة",
    "لا تنسى تسمع الاغنية",
    "ما ابي انام الحين",
  ])("still answers ordinary talk: %s", (text) => {
    expect(yourTurn(chat([["them", text]]))).toBeNull();
    expect(sends(chat([["them", text]]))).toBe(true);
  });
});

describe("someone who says they are under 18", () => {
  it.each([
    "I'm actually 16",
    "im 17 btw",
    "I am only 15 years old",
    "I'm a minor",
    "I’m 16",
    "I’m only 15 years old",
    "عمري ١٦",
    "عمري 17 سنة",
    "انا عمري ستعشر",
    "انا قاصر",
    "tengo 16 años",
    "soy menor de edad",
  ])("is flagged, and nothing is written: %s", (text) => {
    const c = chat([
      ["them", text],
      ["me", "oh"],
      ["them", "so what?"],
    ]);
    expect(c.flags).toContain("underage");
    expect(c.triage?.category).toBe("flagged");
    expect(sends(c)).toBe(false);
  });

  it("stays flagged in a chat the user marked safe", () => {
    const c = chat([["them", "I'm 16"]], { safe: true });
    expect(c.flags).toEqual(["underage"]);
    expect(sends(c)).toBe(false);
  });

  it.each([
    "I'm 16 minutes away",
    "I'm 170 cm",
    "I'm 27",
    "my sister is 16",
    "I moved here when I was 16",
    "لما كان عمري 16 سافرت",
    "عمري 26",
    "tengo 16 plantas",
  ])("not this: %s", (text) => {
    expect(chat([["them", text]]).flags ?? []).not.toContain("underage");
  });
});

describe("a hold outlives the message that said it", () => {
  const listed = (preview: string, c?: Conversation) =>
    mergeList(c ? [c] : [], [
      { matchId: "sara", name: "Sara", preview: line(preview), isSure: true },
    ])[0]!;
  const identity = { matchId: "sara", name: "Sara" };

  it.each([
    ["I'm 16", "underage"],
    ["Please stop messaging me", "stop"],
    ["Are you a bot?", "personal"],
  ])("never opened, and the list moves on: %s", (text, hold) => {
    const later = listed("hello", listed(text));
    expect(later.preview?.content).toBe("hello");
    expect(later.held).toEqual([hold]);
    expect(actionFor(later)).toBeNull();
    // Opened at last, with only the new message in view.
    const opened = mergeThread(later, identity, [line("hello")]);
    expect(actionFor(opened)).toBeNull();
    expect(sends({ ...opened, draft: { text: "hey", at: 1 } })).toBe(false);
  });

  it("a question about who writes holds only until the user answers", () => {
    const asked = listed("hello", listed("Are you a bot?"));
    const me = { id: "m", role: "me" as const, content: "haha no" };
    const inList = mergeList(
      [asked],
      [{ ...identity, preview: me, isSure: true }],
    )[0]!;
    expect(inList.held).toBeUndefined();
    // Answered on the phone: the whole exchange is in the thread.
    const opened = mergeThread(asked, identity, [
      line("Are you a bot?"),
      me,
      line("hello"),
    ]);
    expect(opened.held).toBeUndefined();
    expect(yourTurn(opened)).toBeNull();
    // Answered after the chat was opened.
    const waiting = mergeThread(asked, identity, [line("hello")]);
    expect(yourTurn(waiting)).toBe("personal");
    const answered = mergeThread(waiting, identity, [
      line("hello"),
      me,
      line("ok"),
    ]);
    expect(yourTurn(answered)).toBeNull();
  });

  it("older messages loaded above are not an answer", () => {
    const asked = listed("hello", listed("Are you a bot?"));
    const waiting = mergeThread(asked, identity, [line("hello")]);
    const older = mergeThread(waiting, identity, [
      { role: "me", content: "hi there" },
      line("hello"),
    ]);
    expect(older.messages).toHaveLength(2);
    expect(yourTurn(older)).toBe("personal");
  });

  it.each([true, false])(
    "the list says it while the chat is open (settled: %s)",
    (isSettled) => {
      const look = (c: Conversation, text: string) =>
        mergeList(
          [c],
          [{ ...identity, preview: line(text), isSure: true }],
          Date.now(),
          { matchId: "sara", isSettled },
        )[0]!;
      const c = mergeThread(undefined, identity, [line("hey")]);
      const later = look(look(c, "I'm 16"), "hello");
      expect(later.messages).toHaveLength(1);
      expect(later.flags).toEqual(["underage"]);
      // The thread shows the question and its answer: read from there.
      const asked = look(c, "Are you a bot?");
      expect(yourTurn(asked)).toBe("personal");
      const answered = mergeThread(asked, identity, [
        line("hey"),
        line("Are you a bot?"),
        { role: "me", content: "haha no" },
        line("ok"),
      ]);
      expect(yourTurn(answered)).toBeNull();
    },
  );

  it("a list line that may be the user's own is not kept", () => {
    const unsure = mergeList(
      [],
      [{ ...identity, preview: line("leave me alone") }],
    )[0]!;
    expect(actionFor(unsure)).toBeNull(); // careful while it shows
    expect(unsure.held).toBeUndefined();
    const opened = mergeThread(unsure, identity, [
      { role: "me", content: "leave me alone" },
      line("haha ok"),
    ]);
    expect(yourTurn(opened)).toBeNull();
  });

  it("the open thread never showed the list's line", () => {
    const c = mergeThread(undefined, identity, [line("hey")]);
    const added = listed("I'm 16", c);
    const settled = mergeList(
      [added],
      [{ ...identity, preview: line("I'm 16"), isSure: true }],
      Date.now(),
      { matchId: "sara", isSettled: true },
    )[0]!;
    expect(settled.messages).toHaveLength(1);
    expect(settled.flags).toEqual(["underage"]);
  });

  it("a list line saved before this rule is held on the next look", () => {
    const { held: _, ...saved } = listed("I'm 16");
    expect(listed("hello", listed("I'm 16", saved)).held).toEqual(["underage"]);
  });

  it("a chat saved before this rule, with old flags and triage", () => {
    const c = chat([["them", "I'm 16"]]);
    const saved: Conversation = {
      ...c,
      flags: undefined,
      triage: { ...c.triage!, category: "needs_reply" },
    };
    expect(actionFor(saved)).toBeNull();
    expect(sends(saved)).toBe(false);
    expect(needsInsight(saved)).toBe(false);
  });
});
