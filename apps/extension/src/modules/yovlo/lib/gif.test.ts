// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import { withTriage } from "./analyze";
import { actionFor } from "./auto-draft";
import { isGeneric } from "./generic";
import { GIF } from "./gif";
import { learnStyle } from "./learn";
import { newerThan } from "./reply-box";
import { extractThread } from "./tinder";
import { mergeThread } from "./tinder-sync";

import type { Message } from "./storage";

const me = (content: string): Message => ({ role: "me", content });
const them = (content: string): Message => ({ role: "them", content });

/** As Tinder marks them up (recon 2026-12). */
const text = (role: Message["role"], words: string, name = "Sam") =>
  `<div role="article"><div class="msgHelper">${role === "them" ? '<div class="msgBackground--received"></div>' : "<div></div>"}<div class="msg${role === "them" ? " msg--received" : ""}"><span><strong class="Hidden">${role === "me" ? "You" : name}:</strong><span class="text">${words}</span></span></div></div></div>`;
const gif = (role: Message["role"], name = "Sam") =>
  text(role, "", name)
    .replace(/:<\/strong>/, " sent a gif:</strong>")
    .replace('<span class="text"></span>', '<div><img alt=""></div>');
const read = (...articles: string[]) => {
  document.body.innerHTML = `<ol aria-label="Messages">${articles.join("")}</ol>`;
  return extractThread(document).map(({ role, content }) => ({
    role,
    content,
  }));
};
const sam = { matchId: "m1", name: "Sam" };

describe("reading a chat with GIFs", () => {
  it("the user's GIF is the last message", () => {
    expect(read(text("them", "hey"), gif("me"))).toEqual([
      them("hey"),
      me(GIF),
    ]);
  });

  it("so is theirs", () => {
    expect(read(text("me", "hey"), gif("them"))).toEqual([
      me("hey"),
      them(GIF),
    ]);
  });

  it("theirs is known by name too, if Tinder drops the colors", () => {
    document.body.innerHTML = `<nav aria-label="Sam"></nav><ol aria-label="Messages">${gif("them").replace(/msgBackground--received|msg--received/g, "")}</ol>`;
    expect(extractThread(document)[0]).toMatchObject(them(GIF));
  });

  it("a voice note counts the same", () => {
    expect(
      read(text("them", "hey"), gif("me").replace("<img", "<audio")),
    ).toEqual([them("hey"), me(GIF)]);
  });

  it("older ones stay out", () => {
    expect(
      read(gif("me"), text("me", "hey"), gif("me"), text("them", "yo")),
    ).toEqual([me("hey"), them("yo")]);
  });

  it("someone called Youssef is not the user", () => {
    expect(
      read(text("them", "hey", "Youssef"), gif("them", "Youssef")),
    ).toEqual([them("hey"), them(GIF)]);
  });
});

describe("saving a chat with GIFs", () => {
  const save = (stored: Message[], visible: Message[]) =>
    mergeThread(
      stored.length
        ? withTriage({ ...sam, messages: stored, updatedAt: 1 })
        : undefined,
      sam,
      visible,
    );

  it("after the user's GIF, it is their turn", () => {
    const c = save([them("hey")], [them("hey"), me(GIF)]);
    expect(c.triage?.category).toBe("awaiting");
    expect(actionFor(c)).toBeNull();
  });

  it("their GIF needs an answer, but never from Autopilot", () => {
    const c = save([me("hey")], [me("hey"), them(GIF)]);
    expect(c.triage?.category).toBe("needs_reply");
    expect(actionFor(c)).toBeNull();
  });

  it("the next text takes its place, and the old draft goes", () => {
    const first = {
      ...save([], [them("hey"), them(GIF)]),
      draft: { text: "haha", at: 1 },
    };
    const next = mergeThread(first, sam, [them("hey"), them("well?")]);
    expect(next.messages).toEqual([them("hey"), them("well?")]);
    expect(next.draft).toBeUndefined();
    expect(next.updatedAt).toBeGreaterThan(1);
  });

  it("nothing shown yet keeps what is saved", () => {
    const saved = [them("hey"), me(GIF)];
    expect(save(saved, []).messages).toEqual(saved);
    expect(save(saved, saved).messages).toEqual(saved);
  });
});

it("a GIF teaches nothing about how the user writes", () => {
  const chats = Array.from({ length: 6 }, (_, i) => ({
    ...sam,
    matchId: `m${i}`,
    messages: [me("on my way now"), me(GIF)],
    updatedAt: i,
  }));
  expect(learnStyle(chats)?.words).not.toContain("gif");
  expect(learnStyle(chats)?.sample).toBe(6);
});

it("small talk after a GIF is fine: nobody can say what it showed", () => {
  expect(
    isGeneric("haha nice, how was your day?", { messages: [them(GIF)] }),
  ).toBe(false);
});

describe("seeing a send land after a GIF", () => {
  const known = [them("hey"), them(GIF)];

  it.each([
    ["the text took the GIF's place", [them("hey"), me("haha")], [me("haha")]],
    ["nothing yet", known, []],
    ["another GIF", [...known, me(GIF)], [me(GIF)]],
  ])("%s", (_, thread, newer) =>
    expect(newerThan(thread, known)).toEqual(newer),
  );

  it("a chat of only a GIF", () => {
    expect(newerThan([me("haha")], [them(GIF)])).toEqual([me("haha")]);
    expect(newerThan([them(GIF)], [them(GIF)])).toEqual([]);
  });
});
