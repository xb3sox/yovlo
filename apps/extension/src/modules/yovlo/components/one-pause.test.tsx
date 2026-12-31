// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { storage as browserStorage } from "wxt/utils/storage";

import en from "../../../../../../packages/i18n/src/translations/en/extension.json" with { type: "json" };
import { AiNeedContext } from "../lib/ai-need";
import { checkDone } from "../lib/checked.fake";
import { MODES, storage } from "../lib/storage";
import { unsentReplies } from "../lib/unsent";
import { NavContext } from "./panel/kit";
import { Notices } from "./panel/notices";
import { Autopilot } from "./screens/autopilot";
import { ChatScreen } from "./screens/chat";
import { Chats } from "./screens/chats";
import { PlanDate } from "./screens/plan-date";
import { SettingsScreen } from "./screens/settings";

import type { AiNeedState } from "../lib/ai-need";
import type { Conversation } from "../lib/storage";
import type { Nav } from "./panel/kit";
import type { ReactNode } from "react";
import type { Root } from "react-dom/client";

/** One object: a new one per render would never settle. */
const account = vi.hoisted(() => ({
  user: null,
  cloudAi: false,
  freeDrafts: null,
  isPending: false,
}));

// Automation never runs without a way to stop it, and never with two.

vi.mock("@workspace/i18n", async (original) => ({
  ...(await original<object>()),
  useTranslation: () => ({
    t: (key: string) => at(key),
    i18n: { language: "en" },
  }),
}));
vi.mock("../lib/secrets", () => import("../lib/secrets.fake"));
vi.mock("../lib/account", async (original) => ({
  ...(await original<object>()),
  useAccount: () => account,
}));
vi.mock("~/config/app", () => ({
  appConfig: {
    name: "YOVLO",
    url: "https://yovlo.test",
    locale: "en",
    version: "0",
    theme: {},
  },
}));

const at = (key: string) => {
  const text = key
    .split(".")
    .reduce<unknown>(
      (node, part) => (node as Record<string, unknown> | undefined)?.[part],
      en,
    );
  return typeof text === "string" ? text : key;
};

const NOW = new Date(2026, 11, 24, 10, 0).getTime();
const nav: Nav = {
  detail: null,
  home: () => undefined,
  open: () => undefined,
  back: () => undefined,
};
const READY: AiNeedState = {
  need: null,
  freeDrafts: null,
  canTry: false,
  canSendAlone: true,
  writesOnOpen: true,
  plusOnSale: false,
};

const person = (
  matchId: string,
  more: Partial<Conversation> = {},
): Conversation => ({
  matchId,
  name: matchId,
  messages: [
    { role: "me", content: "Hi! Good weekend?" },
    { role: "them", content: "Lazy one, lots of coffee" },
  ],
  updatedAt: NOW - 60_000,
  ...more,
});

const CHATS = [
  person("lea", { draft: { text: "Coffee?", at: NOW } }),
  person("noa"),
  person("new", { messages: [], preview: { role: "them", content: "Hey" } }),
  person("jess", {
    messages: [
      { role: "them", content: "Send money by crypto to +1 555 010 2030" },
    ],
  }),
];

const SCREENS: [string, ReactNode, { isHome?: boolean; isPlan?: boolean }][] = [
  ["Chats", <Chats key="c" />, { isHome: true }],
  ["a chat with a draft", <ChatScreen key="l" matchId="lea" />, {}],
  ["a chat without one", <ChatScreen key="n" matchId="noa" />, {}],
  ["a chat never opened", <ChatScreen key="w" matchId="new" />, {}],
  ["a scam", <ChatScreen key="j" matchId="jess" />, {}],
  ["Plan a date", <PlanDate key="p" matchId="lea" />, { isPlan: true }],
  ["Autopilot", <Autopilot key="a" />, {}],
  ["Settings", <SettingsScreen key="s" />, {}],
];

const REPLIES = MODES.autopilot;
const LIKES = { ...MODES.copilot, like: "auto" as const };
const STATES: [string, typeof REPLIES, Record<string, unknown>, string][] = [
  ["sending replies", REPLIES, {}, en.status.pause],
  ["liking", LIKES, {}, en.status.pause],
  [
    "about to send",
    REPLIES,
    { autoHold: { matchId: "lea", text: "Coffee?", at: NOW } },
    en.status.pause,
  ],
  ["paused", REPLIES, { automation: { paused: true } }, en.status.resume],
  [
    "paused with nothing automatic",
    MODES.copilot,
    { automation: { paused: true } },
    en.status.resume,
  ],
];

let root: Root;
let host: HTMLElement;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("chrome", fakeBrowser);
  vi.useFakeTimers({ now: NOW, shouldAdvanceTime: true });
  fakeBrowser.reset();
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  unsentReplies.reset();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe.each(STATES)("while %s", (_, actions, stored, word) => {
  it.each(SCREENS)(
    "%s has one way to stop or go on",
    async (__, screen, on) => {
      await storage.setSettings({
        actions,
        likeWho: "everyone",
        onboarded: true,
      });
      await storage.setKillSwitches({ automation: true, photos: true });
      await storage.setAutoRegion(true);
      await checkDone();
      await browserStorage.setItems(
        Object.entries({ conversations: CHATS, ...stored }).map(
          ([key, value]) => ({ key: `local:${key}` as const, value }),
        ),
      );
      await act(async () =>
        root.render(
          <QueryClientProvider client={new QueryClient()}>
            <NavContext.Provider value={nav}>
              <AiNeedContext.Provider value={READY}>
                <Notices isHome={on.isHome ?? false} isPlan={on.isPlan} />
                {screen}
              </AiNeedContext.Provider>
            </NavContext.Provider>
          </QueryClientProvider>,
        ),
      );
      await act(() => vi.advanceTimersByTimeAsync(300));
      const ways = [...host.querySelectorAll("button")]
        .map((button) => button.textContent.trim())
        .filter((text) =>
          [en.status.pause, en.status.resume, en.chat.resumeSend].includes(
            text,
          ),
        );
      expect(ways).toHaveLength(1);
      expect(ways[0]).toMatch(new RegExp(`^${word}`));
    },
  );
});
