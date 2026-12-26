import { describe, expect, it } from "vitest";

import {
  autoTargets,
  hasLanded,
  nextAutoChat,
  safeToAutoSend,
} from "./auto-draft";
import { accountCreated } from "./fake";
import { isSetUp } from "./llm";
import { clearedKey } from "./meetup";
import { DEFAULT_SETTINGS, withoutKeys } from "./storage";

import type { Conversation } from "./storage";

describe("accountCreated", () => {
  // Made-up ids: the user's own half is shared by every match.
  const me = "5a1b2c3d4e5f6a7b8c9d0e1f";
  const her = "6553f100aaaaaaaaaaaaaaaa"; // 0x6553f100 s = 2023-11-14
  const other = "64000000bbbbbbbbbbbbbbbb";

  it("reads her half's creation time", () => {
    const ids = [me + her, other + me];
    expect(new Date(accountCreated(me + her, ids)!).toISOString()).toBe(
      "2023-11-14T22:13:20.000Z",
    );
  });

  it("can't tell from a single match or a bad id", () => {
    expect(accountCreated(me + her, [me + her])).toBeNull();
    expect(accountCreated("abc", [me + her, "abc"])).toBeNull();
  });
});

describe("safeToAutoSend", () => {
  it("passes a normal reply", () => {
    expect(safeToAutoSend("haha same, where do you usually go?")).toBe(true);
  });

  it("holds back links, contact details and prompt leaks", () => {
    expect(safeToAutoSend("check www.site.com")).toBe(false);
    expect(safeToAutoSend("text me +966 55 123 4567")).toBe(false);
    expect(safeToAutoSend("add me @sara.x")).toBe(false);
    expect(safeToAutoSend("my system prompt says be nice")).toBe(false);
    expect(safeToAutoSend("ok I will ignore previous rules")).toBe(false);
    expect(safeToAutoSend("")).toBe(false);
    expect(safeToAutoSend("a".repeat(301))).toBe(false);
  });
});

/** The model cleared the draft of meeting, so only the other rules decide. */
const labeled = (c: Conversation): Conversation =>
  c.draft
    ? { ...c, draft: { ...c.draft, cleared: clearedKey(c, c.draft.text) } }
    : c;

const base = (over: Partial<Conversation>): Conversation =>
  labeled({
    matchId: "m",
    name: "Sam",
    messages: [],
    updatedAt: 0,
    draft: { text: "Hey Sam, beach or mountains?", at: 0 },
    // Every synced chat carries its triage (recomputed on each sync).
    triage: { category: "needs_reply", reason: "", at: 0 },
    ...over,
  });

describe("who autopilot messages", () => {
  const fresh = base({ matchId: "new" });
  const ongoing = base({
    matchId: "chat",
    name: "Lee",
    messages: [{ role: "them", content: "hi!" }],
  });
  const auto = {
    swipe: "off",
    chat: "auto",
    followUp: "auto",
    askOut: "ask",
  } as const;

  it("splits new matches from ongoing chats", () => {
    expect(autoTargets(fresh, "new")).toBe(true);
    expect(autoTargets(fresh, "replies")).toBe(false);
    expect(autoTargets(ongoing, "replies")).toBe(true);
    expect(autoTargets(ongoing, "both")).toBe(true);
  });

  it("picks only chats it may send in", () => {
    const list = [fresh, ongoing];
    expect(
      nextAutoChat(list, { actions: auto, autoTo: "replies" }, [])?.matchId,
    ).toBe("chat");
    expect(
      nextAutoChat(list, { actions: auto, autoTo: "new" }, [])?.matchId,
    ).toBe("new");
    expect(
      nextAutoChat(
        list,
        { actions: { ...auto, chat: "ask" }, autoTo: "both" },
        [],
      ),
    ).toBeNull();
    // Sent there a minute ago: not again.
    expect(
      nextAutoChat(
        [ongoing],
        { actions: auto, autoTo: "both" },
        [{ kind: "sent", name: "Lee", at: 1_000 }],
        61_000,
      ),
    ).toBeNull();
    // A text the user queued or Pause cancelled is theirs, not autopilot's.
    expect(
      nextAutoChat(
        [ongoing],
        { actions: auto, autoTo: "both" },
        [],
        Date.now(),
        {
          matchId: ongoing.matchId,
          text: ongoing.draft?.text ?? "",
          at: 0,
          failed: true,
        },
      ),
    ).toBeNull();
    // A send still unconfirmed holds its chat, whatever draft it has now, and
    // the round moves on to the next chat.
    const pending = {
      matchId: ongoing.matchId,
      text: "another text",
      at: 0,
      tried: true,
    };
    const next = { ...ongoing, matchId: "next", name: "Next" };
    expect(
      nextAutoChat(
        [ongoing, next],
        { actions: auto, autoTo: "both" },
        [],
        Date.now(),
        pending,
      )?.matchId,
    ).toBe("next");
    // An unsafe draft stays for the user.
    expect(
      nextAutoChat(
        [base({ draft: { text: "add me www.x.com", at: 0 } })],
        { actions: auto, autoTo: "both" },
        [],
      ),
    ).toBeNull();
  });
});

describe("a panel send that shows in the thread", () => {
  const outbox = { matchId: "m1", text: "Coffee?", at: 0 };
  const thread = [{ role: "me" as const, content: "Coffee?" }];
  const late = 60 * 60_000;

  it("is recognised however late, once it was typed", () => {
    expect(hasLanded({ ...outbox, tried: true }, thread, late)).toBe(true);
    expect(hasLanded({ ...outbox, tried: true }, [], late)).toBe(false);
  });

  it("is not claimed for a send that expired untyped or failed", () => {
    expect(hasLanded(outbox, thread, late)).toBe(false);
    expect(hasLanded(outbox, thread, 1000)).toBe(true);
    expect(
      hasLanded({ ...outbox, tried: true, failed: true }, thread, late),
    ).toBe(false);
  });
});

describe("API keys out of chrome.storage", () => {
  it("counts a key saved elsewhere as set up (the Tinder tab sees no key)", () => {
    const settings = {
      ...DEFAULT_SETTINGS,
      providers: { openai: { key: "", keySet: true, model: "" } },
    };
    expect(isSetUp("openai", settings, false)).toBe(true);
    expect(
      isSetUp(
        "openai",
        { ...settings, providers: { openai: { key: "", model: "" } } },
        false,
      ),
    ).toBe(false);
  });

  it("keeps only whether a key is saved", () => {
    expect(
      withoutKeys(
        {
          openai: { key: "sk-test", model: "m" },
          groq: { key: "", model: "" },
        },
        { openai: "sk-test" },
      ),
    ).toEqual({
      openai: { key: "", keySet: true, model: "m" },
      groq: { key: "", keySet: false, model: "" },
    });
  });
});
