// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { storage as browserStorage } from "wxt/utils/storage";

import { Message, sendMessage } from "~/lib/messaging";

import en from "../../../../../../packages/i18n/src/translations/en/extension.json" with { type: "json" };
import { draftFor } from "../lib/ai";
import { runOutboxOp } from "../lib/outbox";
import { MODES, storage } from "../lib/storage";
import { checkSurvey } from "../lib/survey";
import { unsentPlans, unsentReplies } from "../lib/unsent";
import { AutoHoldBar } from "./panel/auto-hold";
import { ChoiceCard, NavContext } from "./panel/kit";
import { TesterSurvey } from "./panel/survey";
import { ChatScreen } from "./screens/chat";
import { Chats, moveDetail } from "./screens/chats";
import { Dates } from "./screens/dates";
import { PlanDate } from "./screens/plan-date";

import type { OutboxOp } from "../lib/outbox";
import type { Conversation, Outbox } from "../lib/storage";
import type { Nav } from "./panel/kit";
import type { ReactNode } from "react";
import type { Root } from "react-dom/client";

// Peach means "yours, and not final yet" (docs/BRAND.md, "The peach rule").
// Each state is rendered by its real screen; the fill it sits on must be the
// right one, and a word plus an icon must say the same.

const find = (path: string) =>
  path
    .split(".")
    .reduce<unknown>(
      (at, part) => (at as Record<string, unknown> | undefined)?.[part],
      en,
    );

/** The real English text, without loading the i18n runtime. */
vi.mock("@workspace/i18n", async (original) => ({
  ...(await original<object>()),
  useTranslation: () => ({
    t: (key: string, values: Record<string, unknown> = {}) => {
      const text =
        find(key) ?? find(`${key}_${values.count === 1 ? "one" : "other"}`);
      return (typeof text === "string" ? text : key).replace(
        /\{\{(\w+)\}\}/g,
        (_, name: string) => String(values[name]),
      );
    },
    i18n: { language: "en" },
  }),
}));

/** The Tinder tab and the AI answer only what a test tells them to. */
vi.mock("~/lib/messaging", async (original) => ({
  ...(await original<object>()),
  sendMessage: vi.fn<(type: string, data?: unknown) => Promise<unknown>>(),
}));
vi.mock("../lib/ai", async (original) => ({
  ...(await original<object>()),
  draftFor: vi.fn<() => Promise<{ text: string }>>(() =>
    Promise.resolve({ text: "" }),
  ),
}));
vi.mock("../lib/survey", async (original) => ({
  ...(await original<object>()),
  checkSurvey: vi.fn<() => Promise<boolean>>(() => Promise.resolve(false)),
}));
vi.mock("./panel/shared", async (original) => ({
  ...(await original<object>()),
  tinderTab: () => Promise.resolve({ id: 1 }),
}));

/** The background, as it is: it keeps what went out. */
const background = (type: string, data?: unknown) =>
  type === Message.OUTBOX
    ? runOutboxOp(data as OutboxOp)
    : Promise.resolve(false);

const NOW = new Date(2026, 11, 24, 10, 0).getTime();
const HOUR = 3_600_000;
const DRAFT = "Coffee sounds perfect, any favorite spot?";
const SATURDAY = new Date(2026, 11, 26, 19, 0).toISOString();

const person = (
  matchId: string,
  name: string,
  more: Partial<Conversation> = {},
): Conversation => ({
  matchId,
  name,
  messages: [
    { role: "me", content: "Great, went hiking. Yours?" },
    { role: "them", content: "Lazy one, lots of coffee :)" },
  ],
  updatedAt: NOW - 60_000,
  ...more,
});

const lea = person("lea", "Lea", {
  draft: { text: DRAFT, at: NOW, options: [DRAFT, "How about Saturday?"] },
});
const mia = person("mia", "Mia", {
  messages: [{ role: "them", content: "Saturday works!" }],
  date: { stage: "proposed", at: NOW, when: SATURDAY, place: "Café Sol" },
});
const sara = person("sara", "Sara", {
  date: { stage: "confirmed", at: NOW, when: SATURDAY, place: "Museum café" },
});
/** They agreed, but no day YOVLO can read yet. */
const tom = person("tom", "Tom", {
  date: { stage: "confirmed", at: NOW, when: "Sat 7 pm" },
});

const open = vi.fn<Nav["open"]>();
const nav: Nav = {
  detail: null,
  home: () => undefined,
  open,
  back: () => undefined,
};

let root: Root;
let host: HTMLElement;

const show = async (
  screen: ReactNode,
  conversations: Conversation[],
  stored: Record<string, unknown> = {},
) => {
  await browserStorage.setItems(
    Object.entries({
      settings: { onboarded: true, disclosureAccepted: 1, locale: "en" },
      conversations,
      ...stored,
    }).map(([key, value]) => ({ key: `local:${key}` as const, value })),
  );
  await act(async () => {
    root.render(
      <NavContext.Provider value={nav}>{screen}</NavContext.Provider>,
    );
  });
  await act(() => vi.advanceTimersByTimeAsync(300));
};

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("chrome", fakeBrowser);
  vi.useFakeTimers({ now: NOW });
  fakeBrowser.reset();
  vi.mocked(sendMessage).mockImplementation(background);
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  unsentReplies.reset();
  unsentPlans.reset();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** The innermost element that holds exactly this text. */
const byText = (text: string, scope: Element = host) => {
  const found = [...scope.querySelectorAll("*")].filter(
    (el) => el.textContent?.trim() === text,
  );
  const last = found.at(-1);
  if (!last) throw new Error(`"${text}" is not on the screen`);
  return last;
};

/** The fill an element sits on: its own `bg-…`, else the nearest one around. */
const fillOf = (el: Element | null): string => {
  for (let at = el; at && at !== host; at = at.parentElement) {
    const fill = [...at.classList].find((c) =>
      /^bg-(?!transparent)[a-z]/.test(c),
    );
    if (fill) return fill;
  }
  return "none";
};

const isOn = (el: Element) => el.getAttribute("aria-checked") === "true";

const hasIcon = (el: Element | null, name: string) =>
  Boolean(el?.querySelector(`svg.lucide-${name}`));

const peach = () =>
  [...host.querySelectorAll("*")].filter((el) =>
    [...el.classList].some((c) => /^bg-(draft|peach)/.test(c)),
  );

const MINUTE = 60_000;
const INVITE = "Dinner at Café Sol on Saturday at 7?";

/** One Send of `text` to Lea, `ago` ms back. */
const queued = (text: string, ago: number, more: Partial<Outbox> = {}) => ({
  outbox: { id: "1", matchId: "lea", text, at: NOW - ago, ...more },
  manualSends: { lea: [text] },
});
/** It went out `ago` ms back; Tinder's thread has not been read since. */
const landed = (text: string, ago: number, kind: "sent" | "invite") => ({
  outbox: null,
  manualSends: { lea: [text] },
  sends: {
    lea: [{ text, at: NOW - ago - 5_000, tried: true, thread: lea.messages }],
  },
  activity: [
    { kind, name: "Lea", matchId: "lea", via: "panel", at: NOW - ago },
  ],
});

type Look = "draft" | "sending" | "sent" | "unsure";

/** Every state of the send queue, and how a box with those words must look. */
const QUEUE: [
  string,
  Look,
  (text: string, kind: "sent" | "invite") => Record<string, unknown>,
][] = [
  ["nothing sent", "draft", () => ({})],
  ["queued", "sending", (text) => queued(text, 5_000)],
  ["being typed", "sending", (text) => queued(text, 5_000, { tried: true })],
  [
    "typed, never seen in the thread",
    "unsure",
    (text) => queued(text, 2 * MINUTE, { tried: true }),
  ],
  [
    "typed an hour ago, never seen",
    "unsure",
    (text) => queued(text, HOUR, { tried: true }),
  ],
  ["queued, never picked up", "draft", (text) => queued(text, 2 * MINUTE)],
  [
    "refused by Tinder",
    "draft",
    (text) => queued(text, 5_000, { tried: true, failed: true }),
  ],
  [
    "stopped by Pause",
    "draft",
    (text) => ({
      ...queued(text, 5_000),
      automation: { paused: true, pausedAt: NOW - 1_000 },
    }),
  ],
  ["sent just now", "sent", (text, kind) => landed(text, 5_000, kind)],
  [
    "sent 5 minutes ago",
    "sent",
    (text, kind) => landed(text, 5 * MINUTE, kind),
  ],
  [
    "sent an hour ago, never seen in the thread",
    "unsure",
    (text, kind) => landed(text, HOUR, kind),
  ],
  [
    "another chat's message on its way",
    "draft",
    (text) => ({
      outbox: { ...queued(text, 5_000).outbox, matchId: "mia" },
    }),
  ],
];

const DRAFTED = NOW - 2 * HOUR;
describe("not sent yet is peach", () => {
  it("a draft: peach, a pencil and the words", async () => {
    await show(<ChatScreen matchId="lea" />, [lea]);
    expect(fillOf(host.querySelector("textarea"))).toBe("bg-draft");
    const label = byText("Draft, not sent");
    expect(hasIcon(label, "pencil")).toBe(true);
    // The state is read out with the box, not only shown above it.
    expect(
      host.querySelector("textarea")?.getAttribute("aria-describedby"),
    ).toContain(label.id);
  });

  it("an empty reply box is not a draft", async () => {
    await show(<ChatScreen matchId="mia" />, [mia]);
    expect(fillOf(host.querySelector("textarea"))).not.toBe("bg-draft");
    expect(host.textContent).not.toContain("not sent");
  });

  it("an invitation: peach, a pencil and the words", async () => {
    const retry = {
      id: "1",
      matchId: "lea",
      text: "Café Sol on Saturday?",
      at: NOW,
      failed: true,
      plan: { when: SATURDAY, place: "Café Sol" },
    } satisfies Outbox;
    await show(<PlanDate matchId="lea" retry={retry} />, [lea]);
    const box = host.querySelector("textarea");
    expect(box?.value).toBe("Café Sol on Saturday?");
    expect(fillOf(box)).toBe("bg-draft");
    expect(hasIcon(byText("Invitation, not sent"), "pencil")).toBe(true);
  });

  it("an invitation drafted in the chat says so", async () => {
    await show(<ChatScreen matchId="lea" />, [
      { ...lea, draft: { text: "Dinner?", at: NOW, kind: "date" } },
    ]);
    expect(byText("Invitation, not sent")).toBeTruthy();
  });

  it("a message Autopilot leaves to you is marked once, with the reason", async () => {
    const text = "Dinner on Saturday at 7?";
    await show(
      <ChatScreen matchId="lea" />,
      [{ ...lea, draft: { text, at: NOW, kind: "date" } }],
      {
        settings: {
          onboarded: true,
          disclosureAccepted: 1,
          locale: "en",
          actions: { ...MODES.autopilot, askOut: "ask" },
        },
        autoRegion: { allowed: true, at: NOW },
      },
    );
    const why = [...host.querySelectorAll("p > span")].find((el) =>
      el.textContent?.includes("it waits for you to send this"),
    );
    expect(why).toBeTruthy();
    expect(hasIcon(byText("Invitation, not sent"), "pencil")).toBe(true);
    expect(peach()).toEqual([
      host.querySelector("textarea")?.closest('[data-slot="input-group"]'),
    ]);
  });

  it("Autopilot's message while it waits, and nothing else on its card", async () => {
    await show(<AutoHoldBar isHome={false} />, [lea], {
      autoHold: {
        matchId: "lea",
        text: DRAFT,
        at: NOW,
      },
    });
    expect(fillOf(byText(DRAFT))).toBe("bg-draft");
    expect(peach()).toHaveLength(1);
  });

  it("a reply in a date to confirm says Ready with a pencil", async () => {
    await show(<Chats />, [{ ...mia, draft: lea.draft }]);
    const label = byText("Ready");
    expect(fillOf(label)).toBe("bg-draft");
    expect(hasIcon(label, "pencil")).toBe(true);
  });

  it.each(QUEUE)("a date to confirm, %s: %s", async (_, look, stored) => {
    const c = { ...mia, matchId: "lea", name: "Lea" };
    await show(
      <Chats />,
      [{ ...c, draft: { text: DRAFT, at: DRAFTED } }],
      stored(DRAFT, "sent"),
    );
    // Only words that are not out yet are called a draft.
    expect(host.textContent?.includes("Ready")).toBe(look === "draft");
  });

  it("a first message that is ready, and nothing else there", async () => {
    await show(<Chats />, [
      person("ana", "Ana", {
        messages: [],
        draft: { text: "Hi Ana", at: NOW },
      }),
      person("noa", "Noa", { messages: [] }),
    ]);
    const ready = byText("Ready");
    expect(ready.closest("[data-match]")).toBe(
      host.querySelector('[data-match="ana"]'),
    );
    expect(peach()).toEqual([ready]);
    expect(fillOf(byText("Noa"))).toBe("bg-card");
  });

  it("in Chats the row says Ready with a pencil", async () => {
    await show(<Chats />, [mia, lea]);
    const ready = byText("Ready");
    expect(fillOf(ready)).toBe("bg-draft");
    expect(hasIcon(ready, "pencil")).toBe(true);
  });
});

const them = (content: string) => ({ role: "them" as const, content });

/** Types over what the box holds, as a user would. */
const type = async (text: string) => {
  const box = host.querySelector("textarea")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      "value",
    )?.set?.call(box, text);
    box.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

const BOXES: ["reply" | "invitation" | "plan", string][] = [
  ["reply", DRAFT],
  ["invitation", INVITE],
  ["plan", INVITE],
];

/** Lea's box: a reply, an invitation in the chat, or the Plan a date form. */
const openBoxOf = async (
  kind: (typeof BOXES)[number][0],
  text: string,
  stored: Record<string, unknown>,
) => {
  if (kind === "plan")
    unsentPlans.set("lea", {
      kind: "dinner",
      place: "Café Sol",
      day: "2026-12-26",
      time: "19:00",
      text,
      written: text,
      sentAt: DRAFTED,
      reviewed: JSON.stringify(["dinner", SATURDAY, "Café Sol", 2]),
    });
  await show(
    kind === "plan" ? <PlanDate matchId="lea" /> : <ChatScreen matchId="lea" />,
    [
      person(
        "lea",
        "Lea",
        kind === "plan"
          ? {}
          : {
              draft: {
                text,
                at: DRAFTED,
                ...(kind === "invitation" && { kind: "date" as const }),
              },
            },
      ),
    ],
    stored,
  );
};

const sendButton = () =>
  [...host.querySelectorAll("button")].find((b) =>
    [en.chat.send, en.chat.sendInvite].includes(b.textContent?.trim() ?? ""),
  );

/** Sent: the words in ink, and who is next. The box is one tap away. */
const writeMore = async (text: string) => {
  expect(host.querySelector("textarea")).toBeNull();
  expect(byText("Sent to Lea")).toBeTruthy();
  expect(fillOf(byText(text))).toBe("bg-sent");
  expect(sendButton()).toBeUndefined();
  await act(async () =>
    (byText(en.chat.writeMore) as HTMLButtonElement).click(),
  );
};

/** How the box is marked: fill, icon and words, and whether Send works. */
const boxNow = () => {
  const box = host.querySelector("textarea");
  const label = document.getElementById(
    box?.getAttribute("aria-describedby")?.split(" ")[0] ?? "",
  );
  const isPeach = fillOf(box) === "bg-draft";
  return {
    isPeach,
    words: label?.textContent?.trim(),
    icon: ["pencil", "check", "loader-circle"].find((x) => hasIcon(label, x)),
    saysNotSent: /, not sent/.test(host.textContent ?? ""),
    // A draft may wait its turn. Words that are out never go out twice.
    isSendOff: isPeach || sendButton()?.disabled === true,
  };
};

const looks = (look: Look, unsent: string) => ({
  isPeach: look === "draft",
  words: {
    draft: unsent,
    sending: en.chat.status.sending,
    sent: en.chat.status.sent,
    unsure: en.chat.yourMessage,
  }[look],
  icon: {
    draft: "pencil",
    sending: "loader-circle",
    sent: "check",
    unsure: undefined,
  }[look],
  saysNotSent: look === "draft",
  isSendOff: true,
});

describe.each(BOXES)("Send, in a box with a %s", (kind, text) => {
  const unsent =
    kind === "reply" ? en.chat.draftUnsent : en.plan.invitationUnsent;

  it.each(QUEUE)("%s: %s", async (_, look, stored) => {
    await openBoxOf(
      kind,
      text,
      stored(text, kind === "reply" ? "sent" : "invite"),
    );
    if (look === "sent" && kind !== "plan") await writeMore(text);
    expect(host.querySelector("textarea")?.value).toBe(text);
    expect(boxNow()).toEqual(looks(look, unsent));

    // Other words are a new draft, whatever happened to the old ones.
    await type("Something else");
    expect(boxNow()).toEqual(looks("draft", unsent));
    await type(text);
    expect(boxNow()).toEqual(looks(look, unsent));
  });

  it("turns from sending to unsure while it is open", async () => {
    await openBoxOf(kind, text, queued(text, 50_000, { tried: true }));
    expect(boxNow()).toEqual(looks("sending", unsent));
    await act(() => vi.advanceTimersByTimeAsync(15_000));
    expect(boxNow()).toEqual(looks("unsure", unsent));
  });

  it("turns from sending to sent while it is open", async () => {
    await openBoxOf(kind, text, queued(text, 5_000, { tried: true }));
    await act(async () => {
      for (const [key, value] of Object.entries(landed(text, 0, "sent")))
        await browserStorage.setItem(`local:${key}`, value);
    });
    if (kind !== "plan") await writeMore(text);
    expect(boxNow()).toEqual(looks("sent", unsent));
  });
});

/** The Tinder tab types the queued Send and sees it land. */
/** A message in Tinder's own copy of the chat: old drafts leave with it. */
const says = async (...more: Conversation["messages"]) => {
  const all = await storage.getConversations();
  await act(async () => {
    await browserStorage.setItem(
      "local:conversations",
      all.map((c) => ({
        ...c,
        draft: undefined,
        messages: [...c.messages, ...more],
      })),
    );
    await vi.advanceTimersByTimeAsync(300);
  });
};

const goesOut = () =>
  act(async () => {
    // Storage writes wait on timers: let them pass while this runs.
    await vi.advanceTimersByTimeAsync(300);
    const out = (async () => {
      const ref = (await storage.getOutbox())!;
      await runOutboxOp({ kind: "claim", ref });
      const c = (await storage.getConversations()).find(
        (x) => x.matchId === ref.matchId,
      )!;
      await storage.markSent(c, false, "panel", ref.as);
      await runOutboxOp({ kind: "replace", ref, next: null });
    })();
    await vi.advanceTimersByTimeAsync(300);
    await out;
  });

/** Lea's reply where home can show it: alone, among others, or as an opener. */
const LISTS: [string, Conversation[], Conversation["messages"]][] = [
  ["the only row", [], lea.messages],
  ["a row", [mia], lea.messages],
  ["a first message", [], []],
];

describe.each(LISTS)("Lea's reply in %s", (_, others, messages) => {
  const ready = /Ready/;
  const chat = { ...lea, messages, draft: { text: DRAFT, at: DRAFTED } };
  const row = () => host.textContent ?? "";
  const screen = <Chats />;
  /** Peach that is Lea's: the person before her has a plan to confirm. */
  const peachNow = () =>
    peach().filter((el) => !/not confirmed|Pending/.test(el.textContent ?? ""));

  it.each(QUEUE)("%s: %s", async (__, look, stored) => {
    await show(screen, [...others, chat], stored(DRAFT, "sent"));
    const isDraft = look === "draft";
    expect(ready.test(row())).toBe(isDraft);
    expect(peachNow().length > 0).toBe(isDraft);
    // Nor is it asked for again in other words.
    if (!isDraft)
      // Sent: she is off the list altogether.
      expect(
        host.querySelector('[data-match="lea"]')?.textContent ?? "",
      ).not.toMatch(/Ready|Write|Open/);
  });

  it("agrees with the box on words of your own", async () => {
    await show(<ChatScreen matchId="lea" />, [...others, chat]);
    await type("My own words");
    await act(async () => sendButton()?.click());
    await goesOut();
    await show(screen, [...others, chat]);
    expect(ready.test(row())).toBe(false);
    expect(peachNow()).toEqual([]);
    await show(<ChatScreen matchId="lea" />, [...others, chat]);
    await writeMore("My own words");
    expect(boxNow()).toEqual(looks("sent", en.chat.draftUnsent));
  });

  it("stays on who is next once it is in the chat, until they answer", async () => {
    await show(<ChatScreen matchId="lea" />, [chat]);
    await act(async () => sendButton()?.click());
    await goesOut();
    await says({ role: "me", content: DRAFT });
    expect(host.textContent).toContain("Sent to Lea");
    expect(host.querySelector("textarea")).toBeNull();
    await says({ role: "them", content: "Yes! When?" });
    expect(host.textContent).not.toContain("Sent to Lea");
    expect(host.querySelector("textarea")?.value).toBe("");
  });

  it("is a draft again once its Send expires", async () => {
    await show(screen, [...others, chat], queued(DRAFT, 50_000));
    expect(ready.test(row())).toBe(false);
    // Never picked up: it surely failed, so it is a draft again.
    await act(() => vi.advanceTimersByTimeAsync(15_000));
    expect(ready.test(row())).toBe(true);
  });
});

it.each([
  ["reply", lea.messages],
  ["first message", []],
])("an unsure %s points to the check, in plain style", async (_, messages) => {
  await show(
    <Chats />,
    [{ ...lea, messages, draft: { text: DRAFT, at: DRAFTED } }],
    queued(DRAFT, HOUR, { tried: true }),
  );
  expect(fillOf(byText(en.chat.status.unsure))).toBe("bg-card");
});

describe("a message that is out is never peach", () => {
  /** The panel is closed (its memory is gone) and opened on Lea's chat. */
  const reopen = async (conversations: Conversation[]) => {
    await act(async () => root.render(null));
    unsentReplies.reset();
    await show(<ChatScreen matchId="lea" />, conversations);
  };

  it.each([
    ["the draft", null, DRAFT],
    ["another version", "How about Saturday?", "How about Saturday?"],
    ["your own words", null, "My own words"],
  ])("%s stays out in a reopened panel", async (_, option, text) => {
    const chats = [{ ...lea, draft: { ...lea.draft!, at: DRAFTED } }];
    await show(<ChatScreen matchId="lea" />, chats);
    if (option)
      await act(async () =>
        host
          .querySelector<HTMLElement>(`[aria-label="${en.chat.versionAfter}"]`)
          ?.click(),
      );
    else await type(text);
    await act(async () => sendButton()?.click());
    await goesOut();
    await reopen(chats);
    await writeMore(text);
    expect(host.querySelector("textarea")?.value).toBe(text);
    expect(boxNow()).toEqual(looks("sent", en.chat.draftUnsent));

    // Never "Sent" for ever, and never one tap from going out again.
    vi.setSystemTime(Date.now() + 11 * MINUTE);
    await reopen(chats);
    expect(host.querySelector("textarea")?.value).toBe(text);
    expect(boxNow()).toEqual(looks("unsure", en.chat.draftUnsent));
    await show(<Chats />, chats);
    expect(fillOf(byText(en.chat.status.unsure))).toBe("bg-card");

    // The user looked: the words are a draft again, and can go out.
    await runOutboxOp({ kind: "checked", matchId: "lea", text });
    await reopen(chats);
    expect(host.querySelector("textarea")?.value).toBe(text);
    expect(boxNow()).toEqual({
      ...looks("draft", en.chat.draftUnsent),
      isSendOff: true,
    });
    expect(sendButton()?.disabled).toBe(false);
  });

  it("three replies to your opener free the box for the next draft", async () => {
    const opener = { ...lea, messages: [], draft: undefined };
    await show(<ChatScreen matchId="lea" />, [opener]);
    await type("Hey you");
    await act(async () => sendButton()?.click());
    await goesOut();
    await show(<ChatScreen matchId="lea" />, [
      {
        ...lea,
        messages: [
          { role: "me", content: "Hey you" },
          them("Hey!"),
          them("Nice profile"),
          them("Coffee sometime?"),
        ],
        draft: { text: "Sure, Saturday?", at: Date.now() },
      },
    ]);
    expect(host.querySelector("textarea")?.value).toBe("Sure, Saturday?");
    expect(boxNow()).toEqual(looks("draft", en.chat.draftUnsent));
  });

  it("Autopilot's unsure message is something to check on Chats", async () => {
    const chats = [
      { ...lea, autoTried: [DRAFT], draft: { text: DRAFT, at: DRAFTED } },
    ];
    await show(<Chats />, chats, {
      sends: {
        lea: [
          {
            text: DRAFT,
            at: NOW - 3 * HOUR,
            tried: true,
            auto: true,
            thread: lea.messages,
          },
        ],
      },
    });
    expect(byText(en.chat.status.unsure)).toBeTruthy();
    expect(host.textContent).not.toContain(en.chats.noOne);
    await reopen(chats);
    expect(boxNow()).toEqual(looks("unsure", en.chat.draftUnsent));
  });

  it("a draft that was edited before Send is still a draft", async () => {
    const { activity } = landed("Edited", 5_000, "sent");
    await show(
      <ChatScreen matchId="lea" />,
      [{ ...lea, draft: { text: DRAFT, at: DRAFTED } }],
      {
        manualSends: { lea: [DRAFT, "Edited"] },
        activity: activity.map((a) => ({ ...a, as: "edited" })),
      },
    );
    expect(boxNow()).toEqual(looks("draft", en.chat.draftUnsent));
  });

  it("repeats only the last message: the chat itself is in Tinder", async () => {
    await show(<ChatScreen matchId="mia" />, [
      { ...mia, messages: lea.messages },
    ]);
    // Theirs: a bubble you can read, not a line of small print.
    expect(fillOf(byText("Lazy one, lots of coffee :)"))).toBe("bg-card");
    expect(host.textContent).not.toContain("Great, went hiking. Yours?");
  });

  it("shows your own last message as sent", async () => {
    await show(<ChatScreen matchId="mia" />, [
      { ...mia, messages: [{ role: "me", content: "See you there" }] },
    ]);
    const mine = [...host.querySelectorAll("p")].find((p) =>
      p.textContent?.includes("See you there"),
    );
    expect(fillOf(mine ?? null)).toBe("bg-sent");
    expect(mine?.textContent).toBe("You: See you there");
  });
});

describe("a plan is peach until it is confirmed, then green", () => {
  it("a pending date has a peach label with a clock", async () => {
    await show(<Dates />, [mia]);
    const label = byText("Pending");
    expect(fillOf(label)).toBe("bg-draft");
    expect(hasIcon(label, "clock")).toBe(true);
  });

  it.each([
    ["Dates", <Dates key="d" />],
    ["Chats", <Chats key="c" />],
    ["Plan a date", <PlanDate key="p" matchId="tom" />],
  ])("Yes · day open is peach with a clock on %s", async (_, screen) => {
    await show(screen, [tom]);
    const label = byText("Yes · day open");
    expect(fillOf(label)).toBe("bg-draft");
    expect(hasIcon(label, "clock")).toBe(true);
  });

  it("a plan to confirm is one peach label on a plain row", async () => {
    await show(<Chats />, [mia]);
    const label = byText("Pending");
    expect(hasIcon(label, "clock")).toBe(true);
    expect(peach()).toEqual([label]);
    expect(fillOf(host.querySelector('[data-match="mia"]'))).toBe("bg-card");
  });

  it("a second date to confirm says Pending", async () => {
    await show(<Chats />, [
      mia,
      { ...mia, matchId: "zoe", name: "Zoe", updatedAt: NOW - HOUR },
    ]);
    const label = byText("Pending");
    expect(fillOf(label)).toBe("bg-draft");
    expect(hasIcon(label, "clock")).toBe(true);
    expect(
      host.querySelector('li [data-match="zoe"], li [data-match="mia"]')
        ?.textContent,
    ).toContain("Pending");
  });

  it("the Summary in Plan a date is peach and says it is not confirmed", async () => {
    await show(<PlanDate matchId="mia" />, [mia]);
    expect(fillOf(byText("Saturday, December 26 at 7:00 PM"))).toBe("bg-draft");
    expect(hasIcon(byText("Your plan, not confirmed"), "clock")).toBe(true);
  });

  it("the Summary of a confirmed date turns peach only once it changes", async () => {
    await show(<PlanDate matchId="sara" />, [sara]);
    expect(fillOf(byText("Saturday, December 26 at 7:00 PM"))).toBe(
      "bg-confirmed",
    );
    const nine = [...host.querySelectorAll("button")].find((b) =>
      /^9\sPM$/.test(b.textContent ?? ""),
    );
    await act(async () => nine?.click());
    expect(fillOf(byText("Saturday, December 26 at 9:00 PM"))).toBe("bg-draft");
  });

  it("a confirmed date is green with a check, up close on Dates", async () => {
    await show(<Dates />, [sara]);
    expect(fillOf(byText("Museum café"))).toBe("bg-confirmed");
    expect(hasIcon(byText("Confirmed"), "check")).toBe(true);
    expect(peach()).toEqual([]);
  });

  it.each([
    ["Chats", <Chats key="c" />],
    ["Plan a date", <PlanDate key="p" matchId="sara" />],
  ])("a confirmed date is green with a check on %s", async (_, screen) => {
    await show(screen, [sara]);
    const label = [...host.querySelectorAll("span")].find(
      (el) => el.textContent?.trim() === "Confirmed" && hasIcon(el, "check"),
    );
    expect(fillOf(label ?? null)).toBe("bg-success");
  });
});

const metOf = async () => (await storage.getConversations())[0]?.date?.met;

describe("This week, under Dates", () => {
  const sent = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      kind: "sent",
      name: "Lea",
      matchId: "lea",
      at: NOW - (i + 1) * HOUR,
    }));

  it("shows no numbers after a few messages, only what went out", async () => {
    await show(<Dates />, [mia], { activity: sent(4) });
    expect(byText(en.today.activity)).toBeTruthy();
    expect(host.textContent).not.toContain(en.week.sent);
    expect(host.textContent).not.toContain("%");
  });

  it("shows the numbers once they mean something", async () => {
    await show(<Dates />, [mia], { activity: sent(5) });
    expect(byText(en.week.sent).parentElement?.textContent).toBe(
      `5${en.week.sent}`,
    );
    // No first message went out: nothing to say about answers.
    expect(host.textContent).not.toContain(en.week.answered);
  });
});

describe("after a confirmed date", () => {
  const past = {
    ...sara,
    date: { ...sara.date!, when: new Date(NOW - 24 * HOUR).toISOString() },
  };
  const press = async (text: string) => {
    const button = [...host.querySelectorAll("button")].find((b) =>
      b.textContent?.startsWith(text),
    );
    expect(button).toBeDefined();
    await act(async () => button?.click());
    // Saving waits its turn.
    await act(() => vi.advanceTimersByTimeAsync(300));
  };

  it("asks once if they met, and keeps the answer here", async () => {
    await show(<Dates />, [past]);
    expect(host.textContent).toContain("Did you meet Sara?");
    expect(host.textContent).toContain("It stays on this computer.");
    await press("We met");
    expect(await metOf()).toBe(true);
    const said = byText("Saved.");
    expect(said.getAttribute("role")).toBe("status");
    expect(document.activeElement).toBe(said);
    await press("Past dates");
    expect(host.textContent).toContain("You met");
  });

  it("does not ask twice", async () => {
    await show(<Dates />, [{ ...past, date: { ...past.date, met: true } }]);
    expect(host.textContent).not.toContain("Did you meet");
  });

  it("offers a new day when they have not met yet", async () => {
    await show(<Dates />, [past]);
    await press("Not yet");
    expect(await metOf()).toBe(false);
    await press("Pick a new day");
  });
});

describe("what you picked is ink", () => {
  it("every picked option in Plan a date", async () => {
    await show(<PlanDate matchId="mia" />, [mia]);
    const picked = [
      ...host.querySelectorAll('[role="radio"][aria-checked="true"]'),
    ];
    expect(picked).toHaveLength(3);
    for (const el of picked) expect(fillOf(el)).toBe("bg-primary");
  });

  it("a picked choice card", async () => {
    await show(<ChoiceCard on title="Copilot" onPick={() => undefined} />, []);
    expect(fillOf(host.querySelector('[role="radio"]'))).toBe("bg-primary");
  });

  it("the picked score and reason in the survey", async () => {
    vi.mocked(checkSurvey).mockResolvedValueOnce(true);
    await show(<TesterSurvey />, []);
    const picks = () => [
      ...host.querySelectorAll<HTMLElement>('[role="radio"]'),
    ];
    await act(async () => picks()[8]?.click());
    await act(async () => picks()[11]?.click());
    expect(picks().filter(isOn)).toHaveLength(2);
    for (const el of picks())
      expect(fillOf(el)).toBe(isOn(el) ? "bg-primary" : "bg-card");
    expect(peach()).toEqual([]);
  });

  it("the ask that suits says why, and is never peach", async () => {
    await show(<ChatScreen matchId="kim" />, [
      person("kim", "Kim", {
        messages: [
          { role: "me", content: "Do you have Instagram?" },
          { role: "them", content: "Yes! What's your Instagram? 😊" },
        ],
      }),
    ]);
    await act(async () => byText(en.chat.ask).closest("button")?.click());
    const marked = [
      ...document.querySelectorAll<HTMLElement>('[role="menuitem"]'),
    ].filter((el) => el.textContent?.includes("Kim mentioned it"));
    expect(marked).toHaveLength(1);
    expect(marked[0]?.textContent).toContain("Instagram");
    expect(peach()).toEqual([]);
  });
});

describe("Autopilot here", () => {
  const menu = async (actions: object) => {
    await show(<ChatScreen matchId="mia" />, [mia], {
      settings: {
        onboarded: true,
        disclosureAccepted: 1,
        locale: "en",
        actions,
      },
      autoRegion: { allowed: true, at: NOW },
    });
    await act(async () =>
      host
        .querySelector<HTMLElement>(`[aria-label="${en.chat.more}"]`)
        ?.click(),
    );
    return document.querySelector<HTMLElement>('[role="menuitemcheckbox"]');
  };

  it("is on where messages go out alone, and one tap turns this chat off", async () => {
    const here = await menu(MODES.autopilot);
    expect(here?.textContent).toContain(en.chat.autoHere);
    expect(here && isOn(here)).toBe(true);
    await act(async () => here?.click());
    // The next save waits for this one.
    await act(() => vi.advanceTimersByTimeAsync(300));
    const saved = await storage.getConversations();
    expect(saved.find((x) => x.matchId === "mia")?.excluded).toBe(true);
  });

  it("is not there when only likes run", async () => {
    expect(await menu({ ...MODES.copilot, like: "auto" })).toBeNull();
  });
});

const tap = (node: Element | null | undefined) =>
  act(async () => (node as HTMLElement | null | undefined)?.click());

describe("earlier drafts in the box", () => {
  const box = () => host.querySelector("textarea")?.value;
  const arrow = (label: string) =>
    host.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`);

  it("browsing costs nothing; only New reply writes, and nothing is lost", async () => {
    vi.mocked(draftFor).mockClear();
    await show(<ChatScreen matchId="lea" />, [lea]);
    expect(host.textContent).toContain("1/2");
    expect(arrow(en.chat.versionBefore)?.disabled).toBe(true);
    await tap(arrow(en.chat.versionAfter));
    expect(box()).toBe("How about Saturday?");
    expect(arrow(en.chat.versionAfter)?.disabled).toBe(true);
    expect(draftFor).not.toHaveBeenCalled();

    vi.mocked(draftFor).mockResolvedValueOnce({ text: "Sushi then?" });
    await tap(byText(en.chat.redo));
    await act(() => vi.advanceTimersByTimeAsync(300));
    expect(draftFor).toHaveBeenCalledTimes(1);
    expect(box()).toBe("Sushi then?");
    expect(host.textContent).toContain("3/3");
    await tap(arrow(en.chat.versionBefore));
    await tap(arrow(en.chat.versionBefore));
    expect(box()).toBe(DRAFT);
    expect(draftFor).toHaveBeenCalledTimes(1);
  });

  it("an invitation that gave way to a reply comes back whole", async () => {
    const invite = { text: "Dinner?", at: NOW, kind: "date" } as const;
    const redo = async (text: string) => {
      vi.mocked(draftFor).mockResolvedValueOnce({ text });
      await tap(byText(en.chat.redo));
      await act(() => vi.advanceTimersByTimeAsync(300));
    };
    const undo = async () => {
      await tap(byText(en.chat.undoChoice));
      await act(() => vi.advanceTimersByTimeAsync(300));
    };
    await show(<ChatScreen matchId="lea" />, [{ ...lea, draft: invite }]);
    await redo("Sushi or tapas?");
    expect(box()).toBe("Sushi or tapas?");
    await undo();
    expect(box()).toBe("Dinner?");
    expect(byText("Invitation, not sent")).toBeTruthy();
    expect((await storage.getConversations())[0]?.draft?.kind).toBe("date");
    // The reply is not lost either.
    await undo();
    expect(box()).toBe("Sushi or tapas?");
    expect((await storage.getConversations())[0]?.draft?.kind).toBeUndefined();

    // They wrote: an invitation to what they said before is over.
    await act(async () => {
      const saved = storage.updateConversation("lea", (c) => ({
        ...c,
        messages: [...c.messages, { role: "them", content: "you there?" }],
        draft: { text: "Always", at: NOW },
      }));
      await vi.advanceTimersByTimeAsync(300);
      await saved;
    });
    expect(box()).toBe("Always");
    expect(host.textContent).not.toContain(en.chat.undoChoice);
  });

  it("the user's own words come back after a look at the others", async () => {
    await show(<ChatScreen matchId="lea" />, [lea]);
    await type("My own words");
    await tap(arrow(en.chat.versionAfter));
    expect(box()).toBe("How about Saturday?");
    await tap(byText(en.chat.undoChoice));
    expect(box()).toBe("My own words");
  });

  it("a rejected one goes; the other stays when no new one comes", async () => {
    // Usage stats ask the browser first; nothing is shared here.
    fakeBrowser.permissions.getAll = async () => ({
      permissions: [],
      origins: [],
    });
    vi.mocked(draftFor).mockResolvedValueOnce({ text: "", error: "rate" });
    await show(<ChatScreen matchId="lea" />, [lea]);
    await tap(arrow(en.chat.more));
    const items = [...document.querySelectorAll('[role="menuitem"]')];
    await tap(items.find((x) => x.textContent?.includes(en.chat.dislike)));
    await act(() => vi.advanceTimersByTimeAsync(300));
    const [saved] = await storage.getConversations();
    expect(saved?.draft?.text).toBe("How about Saturday?");
    expect(saved?.draft?.past).toEqual([]);
  });

  it("one draft has no arrows", async () => {
    await show(<ChatScreen matchId="lea" />, [
      { ...lea, draft: { text: DRAFT, at: NOW } },
    ]);
    expect(arrow(en.chat.versionAfter)).toBeNull();
  });
});

describe("a chat YOVLO leaves to the user", () => {
  const said = (content: string, rest: Partial<Conversation> = {}) =>
    person("noa", "Noa", { messages: [{ role: "them", content }], ...rest });
  const open = async (chat: Conversation, actions: object) => {
    await show(<ChatScreen matchId="noa" />, [chat], {
      settings: {
        onboarded: true,
        disclosureAccepted: 1,
        locale: "en",
        actions,
      },
      autoRegion: { allowed: true, at: NOW },
    });
    return host.textContent;
  };

  it.each([
    ["Please stop messaging me", en.chat.stopWaits],
    ["Are you a bot?", en.chat.personalWaits],
  ])("says why: %s", async (text, why) => {
    expect(await open(said(text), MODES.autopilot)).toContain(why);
    expect(await open(said(text), MODES.copilot)).toContain(why);
    const off = { ...MODES.copilot, chat: "off" };
    expect(await open(said(text), off)).not.toContain(why);
  });

  it("under 18: a warning, and no way to write or to mark it safe", async () => {
    const chat = said("I'm 16", { flags: ["underage"] });
    expect(await open(chat, MODES.autopilot)).toContain(en.chat.underageTip);
    expect(host.textContent).toContain(en.flag.underage);
    expect(host.querySelector("textarea")).toBeNull();
    await act(async () =>
      host
        .querySelector<HTMLElement>(`[aria-label="${en.chat.more}"]`)
        ?.click(),
    );
    expect(document.body.textContent).toContain(en.common.openInTinder);
    expect(document.body.textContent).not.toContain(en.chat.safe);
  });
});

describe("on their turn", () => {
  const mine = (sentAt: number) =>
    person("noa", "Noa", {
      messages: [
        { role: "them", content: "I love jazz" },
        { role: "them", content: "You?" },
        {
          role: "me",
          content: "Same!",
          sentAt: new Date(sentAt).toISOString(),
        },
      ],
    });

  it("says whom we wait for and who is next, not Write a reply", async () => {
    await show(<ChatScreen matchId="noa" />, [mine(NOW - HOUR), mia]);
    expect(host.textContent).toContain("Waiting for Noa");
    expect(host.textContent).toContain("Next: Mia");
    expect(host.textContent).not.toContain(en.chat.write);
    expect(host.querySelector("textarea")).toBeNull();
    await act(async () => (byText(en.chat.writeMore) as HTMLElement).click());
    expect(host.querySelector("textarea")).not.toBeNull();
    expect(host.textContent).toContain(en.chat.write);
  });

  it("keeps the box while words left here are cleared", async () => {
    unsentReplies.set("noa", { text: "And you?" });
    await show(<ChatScreen matchId="noa" />, [mine(NOW - HOUR)]);
    expect(host.querySelector("textarea")?.value).toBe("And you?");
    await type("");
    expect(host.querySelector("textarea")).not.toBeNull();
  });

  it("offers the reply again after days of silence", async () => {
    await show(<ChatScreen matchId="noa" />, [mine(NOW - 5 * 24 * HOUR)]);
    expect(host.textContent).not.toContain("Waiting for Noa");
    expect(host.textContent).toContain(en.chat.write);
  });
});

describe("the rest is never peach", () => {
  it("pages with nothing waiting have no peach at all", async () => {
    const quiet = person("noa", "Noa", { updatedAt: NOW - HOUR });
    for (const screen of [
      <Chats key="c" />,
      <ChatScreen key="m" matchId="noa" />,
    ]) {
      await show(screen, [quiet], { aiOk: false });
      expect(peach().map((el) => el.outerHTML)).toEqual([]);
    }
  });

  it("people are plain rows; a possible scam comes last, with no nudge to answer", async () => {
    await show(<Chats />, [
      mia,
      lea,
      person("jess", "Jess", {
        messages: [
          {
            role: "them",
            content: "Add me on WhatsApp +1 555 010 2030, I trade crypto",
          },
        ],
      }),
    ]);
    const row = (id: string) => host.querySelector(`[data-match="${id}"]`);
    expect(fillOf(row("lea"))).toBe("bg-card");
    expect(row("lea")?.className).not.toContain("destructive");
    expect(fillOf(row("jess"))).toBe("bg-card");
    expect(row("jess")?.textContent).not.toMatch(/Ready|Write|Open/);
    expect(
      [...host.querySelectorAll<HTMLElement>("[data-match]")].at(-1)?.dataset
        .match,
    ).toBe("jess");
  });
});

describe("the words match what is true", () => {
  it("drops an old error once a good draft arrives", async () => {
    const noa = person("noa", "Noa");
    vi.mocked(draftFor).mockResolvedValueOnce({ text: "", error: "rate" });
    await show(<ChatScreen matchId="noa" />, [noa]);
    await act(async () => byText(en.chat.write).closest("button")?.click());
    await act(() => vi.advanceTimersByTimeAsync(300));
    expect(host.textContent).toContain(en.ai.err.rate);

    // Drafted by itself or in another window: not by this button.
    const saved = storage.setDraft("noa", DRAFT, noa.messages.length);
    await act(() => vi.advanceTimersByTimeAsync(300));
    await saved;
    expect(host.querySelector("textarea")?.value).toBe(DRAFT);
    expect(host.textContent).not.toContain(en.ai.err.rate);
  });

  it("says when YOVLO Cloud has drafts again", async () => {
    const noa = person("noa", "Noa");
    await storage.setCloudPause({
      wait: 1,
      until: 1,
      limitUntil: new Date(2027, 0, 12, 14, 30).getTime(),
    });
    vi.mocked(draftFor).mockResolvedValueOnce({ text: "", error: "limit" });
    await show(<ChatScreen matchId="noa" />, [noa]);
    await act(async () => byText(en.chat.write).closest("button")?.click());
    await act(() => vi.advanceTimersByTimeAsync(300));
    expect(host.querySelector('[role="alert"]')?.textContent).toMatch(
      /Jan 12.*2:30/,
    );
    await storage.setCloudPause(null);
  });

  it("words typed while the first draft is on its way win", async () => {
    vi.mocked(draftFor).mockReturnValueOnce(
      new Promise((resolve) => {
        setTimeout(() => resolve({ text: DRAFT }), 2000);
      }),
    );
    await show(<ChatScreen matchId="noa" write />, [person("noa", "Noa")]);
    await act(() => vi.advanceTimersByTimeAsync(300));
    expect(byText(en.chat.stop)).toBeTruthy();
    await type("hey you");
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(host.querySelector("textarea")?.value).toBe("hey you");
    expect(host.querySelector("textarea")?.ariaBusy).not.toBe("true");
  });

  it("a blocked AI names a button that is on this screen", async () => {
    vi.mocked(draftFor).mockResolvedValueOnce({
      text: "",
      error: "permission",
    });
    await show(<ChatScreen matchId="noa" />, [person("noa", "Noa")]);
    await act(async () => byText(en.chat.write).closest("button")?.click());
    await act(() => vi.advanceTimersByTimeAsync(300));
    expect(host.textContent).toContain(en.ai.err.permission);
    expect(en.ai.err.permission).not.toContain(en.settings.test);
    expect(byText(en.ai.open).closest("button")).not.toBeNull();
  });
});

describe("home", () => {
  const dated = (id: string, name: string, when: string) =>
    person(id, name, { date: { stage: "confirmed", at: NOW, when } });
  const done = (kind: string, ago: number, more = {}) => ({
    kind,
    name: "Lea",
    matchId: "lea",
    at: NOW - ago,
    ...more,
  });
  const dock = () => host.querySelector("[data-dock]")?.textContent;

  it("counts who needs an answer", async () => {
    await show(<Chats />, [lea, mia]);
    expect(host.querySelector("h1")?.textContent).toBe("2 to answer");
  });

  it("a tap on Write or on a chat not read yet starts writing, Ready only opens", async () => {
    await show(<Chats />, [
      lea,
      person("noa", "Noa"),
      person("ana", "Ana", {
        messages: [],
        preview: { role: "them", content: "Are you around?" },
      }),
    ]);
    for (const [id, tag, write] of [
      ["lea", "Ready", false],
      ["noa", "Write", true],
      // Not read yet: Tinder opens it first, then it is written.
      ["ana", "Open", true],
    ] as const) {
      const row = host.querySelector<HTMLElement>(`[data-match="${id}"]`);
      expect(row?.textContent).toContain(tag);
      await act(async () => row?.click());
      expect(open).toHaveBeenLastCalledWith({
        screen: "chat",
        matchId: id,
        write,
      });
    }
  });

  it("says what was done today, and nothing about zeros", async () => {
    await show(<Chats />, [lea], {
      activity: [
        done("sent", HOUR),
        done("invite", HOUR),
        done("date", HOUR),
        done("sent", 30 * HOUR),
      ],
      // Liking is off: its count is not today's news.
      likeState: { day: "2026-12-24", likes: 7, skips: 0 },
    });
    expect(byText("Today:").parentElement?.textContent).toBe(
      "Today: 2 replies, 1 date",
    );
    await show(<Chats />, [lea], { activity: [] });
    expect(host.textContent).not.toContain("Today:");
  });

  it("shows the next confirmed date in green, with how many follow", async () => {
    const day = (n: number) => new Date(NOW + n * 24 * HOUR).toISOString();
    await show(<Chats />, [
      dated("zoe", "Zoe", day(3)),
      dated("ana", "Ana", day(1)),
    ]);
    const ticket = [...host.querySelectorAll("button")].find((b) =>
      b.textContent?.startsWith("Ana, tomorrow"),
    );
    expect(ticket?.textContent).toMatch(/and 1 more/);
    expect(fillOf(ticket ?? null)).toBe("bg-confirmed");
    // Never the green alone: a dark check goes with it.
    expect(ticket?.querySelector(".bg-success .lucide-check")).not.toBeNull();
  });

  it("says a message went out by itself, for a moment", async () => {
    await show(<Chats />, [lea], {
      activity: [done("sent", 1_000, { via: "auto" })],
    });
    expect(dock()).toContain("Sent to Lea");
    expect(dock()).toContain(en.status.pause);
    await act(() => vi.advanceTimersByTimeAsync(6_000));
    expect(dock()).not.toContain("Sent to Lea");
  });

  it("never says so for a message you sent yourself", async () => {
    await show(<Chats />, [lea], {
      activity: [done("sent", 1_000, { via: "panel" })],
    });
    expect(dock()).not.toContain("Sent to Lea");
  });

  it.each([
    [true, true],
    [false, false],
  ])("Cancel in time (%s) says the draft is kept", async (isInTime, isSaid) => {
    vi.mocked(sendMessage).mockResolvedValue(isInTime);
    await show(<Chats />, [lea], {
      autoHold: { matchId: "lea", text: DRAFT, at: NOW },
    });
    expect(dock()).toBeUndefined();
    await act(async () =>
      (byText(en.chat.autoHold.cancel) as HTMLButtonElement).click(),
    );
    await browserStorage.removeItem("local:autoHold");
    await act(() => vi.advanceTimersByTimeAsync(500));
    expect(dock()?.includes("Not sent. Lea's draft is kept.")).toBe(isSaid);
  });

  it("without chats, says what to do and still has the dock", async () => {
    await show(<Chats />, []);
    // No Tinder tab here: that comes first.
    expect(host.querySelector("h1")?.textContent).toBe(en.status.coaching);
    expect(byText(en.common.openTinder)).toBeTruthy();
    expect(dock()).toContain(en.status.pause);
  });
});

describe("going to the next chat", () => {
  const next = {
    matchId: "m1",
    name: "Lea",
    messages: [{ role: "them", content: "Hi" }],
    updatedAt: 0,
  } satisfies Conversation;

  it.each([true, false])(
    "starts a draft only where opening may (%s): never a free one",
    (writesOnOpen) =>
      expect(
        moveDetail({ kind: "reply", conversation: next }, writesOnOpen),
      ).toEqual({ screen: "chat", matchId: "m1", write: writesOnOpen }),
  );
});
