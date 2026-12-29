import { describe, expect, it } from "vitest";

import { withTriage } from "./analyze";
import { actionFor, autoText } from "./auto-draft";
import { clearedKey } from "./meetup";
import { DEFAULT_SETTINGS } from "./storage";
import { yourTurn } from "./your-turn";

import type { Conversation, Settings } from "./storage";

const DAY = 86_400_000;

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
