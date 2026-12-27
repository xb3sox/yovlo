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
import { NavContext } from "./panel/kit";
import { Notices } from "./panel/notices";
import { Chats } from "./screens/chats";

import type { AiNeedState } from "../lib/ai-need";
import type { Nav } from "./panel/kit";
import type { Root } from "react-dom/client";

/** The real English text, without loading the i18n runtime. */
vi.mock("@workspace/i18n", async (original) => ({
  ...(await original<object>()),
  useTranslation: () => ({
    t: (key: string) => {
      const text = key
        .split(".")
        .reduce<unknown>(
          (at, part) => (at as Record<string, unknown> | undefined)?.[part],
          en,
        );
      return typeof text === "string" ? text : key;
    },
    i18n: { language: "en" },
  }),
}));
// Settings here are written as the panel (an extension page).
vi.mock("../lib/secrets", () => import("../lib/secrets.fake"));
vi.mock("../lib/account", async (original) => ({
  ...(await original<object>()),
  useAccount: () => ({ user: null, cloudAi: false }),
}));

const nav: Nav = {
  detail: null,
  home: () => undefined,
  open: () => undefined,
  back: () => undefined,
};

const NOW = new Date(2026, 11, 24, 10, 0).getTime();

const READY: AiNeedState = {
  need: null,
  canTry: false,
  freeDrafts: null,
  canSendAlone: true,
  writesOnOpen: true,
  plusOnSale: false,
};

let root: Root;
let host: HTMLElement;
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

/** Autopilot on, where it is offered, with Tinder open; then `more` on top. */
const show = async (
  more: Record<string, unknown> = {},
  {
    isHome = true,
    isPlan = false,
    ai = READY,
    matchId,
  }: {
    isHome?: boolean;
    isPlan?: boolean;
    ai?: AiNeedState;
    matchId?: string;
  } = {},
) => {
  await storage.setSettings({ actions: MODES.autopilot, onboarded: true });
  await storage.setKillSwitches({ automation: true, photos: true });
  await storage.setAutoRegion(true);
  await checkDone();
  await browserStorage.setItems(
    Object.entries({
      conversations: [
        {
          matchId: "lea",
          name: "Lea",
          messages: [{ role: "them", content: "Hey" }],
          updatedAt: NOW,
        },
      ],
      ...more,
    }).map(([key, value]) => ({ key: `local:${key}` as const, value })),
  );
  await act(async () =>
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <NavContext.Provider value={nav}>
          <AiNeedContext.Provider value={ai}>
            <Notices isHome={isHome} isPlan={isPlan} matchId={matchId} />
            {isHome ? <Chats /> : null}
          </AiNeedContext.Provider>
        </NavContext.Provider>
      </QueryClientProvider>,
    ),
  );
  await wait(9000);
};

const tinderTabs = (urls: string[]) =>
  vi
    .spyOn(fakeBrowser.tabs, "query")
    .mockImplementation((() =>
      Promise.resolve(urls.map((url) => ({ url })))) as never);

const HOLD = { matchId: "lea", text: "Coffee?", at: NOW + 9000 };
const UNSURE = {
  id: "1",
  matchId: "lea",
  text: "Coffee?",
  at: NOW - 120_000,
  tried: true,
};
const CHANGED = { which: "composer", at: NOW, failing: ["composer"] };

/** Every notice at once; each next one shows when the one before is gone. */
const EVERYTHING = {
  autoHold: HOLD,
  outbox: UNSURE,
  manualSends: { lea: ["Coffee?"] },
  tinderChanged: CHANGED,
  automation: { paused: true },
  swipeNotice: true,
  repliesNotice: true,
  aiOk: false,
};
const NOTHING_HELD = { autoHold: null };
const NOTHING_OUT = { ...NOTHING_HELD, outbox: null, manualSends: {} };
const TINDER_OK = { ...NOTHING_OUT, tinderChanged: null };
const RESUMED = { ...TINDER_OK, automation: { paused: false } };

const TEXTS = {
  hold: en.chat.autoHold.cancel,
  unsure: en.chat.checked,
  autoPaused: en.status.autoPausedTitle,
  paused: en.status.pausedLine,
  closed: en.status.coaching,
  swipeOff: en.swipeOff.title,
  ai: en.ai.banner,
  changed: en.autopilot.changedDesc,
};
/** The notices alone: the dock always says how YOVLO is doing. */
const shown = () =>
  Object.entries(TEXTS)
    .filter(([, text]) => {
      const page = host.cloneNode(true) as HTMLElement;
      page.querySelector("[data-dock]")?.remove();
      return page.textContent.includes(text);
    })
    .map(([name]) => name);

describe("one notice at a time, safety first", () => {
  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("chrome", fakeBrowser);
    // Storage merges wait a beat: let the fake clock move by itself.
    vi.useFakeTimers({ now: NOW, shouldAdvanceTime: true });
    fakeBrowser.reset();
    tinderTabs(["https://tinder.com/app/recs"]);
    host = document.body.appendChild(document.createElement("div"));
    root = createRoot(host);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it.each([
    ["hold", {}],
    ["unsure", NOTHING_HELD],
    ["autoPaused", NOTHING_OUT],
    ["swipeOff", RESUMED],
    ["changed", { ...RESUMED, swipeNotice: false }],
    ["ai", { ...RESUMED, swipeNotice: false, repliesNotice: false }],
  ])("shows only %s", async (name, solved) => {
    await show({ ...EVERYTHING, ...solved });
    expect(shown()).toEqual([name]);
  });

  it("asks to open Tinder when it is closed", async () => {
    tinderTabs([]);
    await show();
    expect(shown()).toEqual(["closed"]);
  });

  it.each([
    ["Tinder is closed", {}],
    ["it is paused as well", { automation: { paused: true } }],
  ])("has one Open Tinder button without chats: %s", async (_, more) => {
    tinderTabs([]);
    await show({ conversations: [], ...more });
    expect(
      [...host.querySelectorAll("button")].filter(
        (button) => button.textContent === en.common.openTinder,
      ),
    ).toHaveLength(1);
  });

  it("leaves Pause to the dock on Chats, said once", async () => {
    await show({ automation: { paused: true } });
    expect(shown()).toEqual([]);
    const resumes = [...host.querySelectorAll("button")].filter(
      (button) => button.textContent === en.status.resume,
    );
    expect(resumes).toHaveLength(1);
    expect(host.textContent.split(en.status.pausedLine)).toHaveLength(2);
  });

  it("says nothing when nothing is wrong", async () => {
    await show();
    expect(shown()).toEqual([]);
  });

  it("says it is paused in Plan a date too, where Send would only wait", async () => {
    await show(
      { automation: { paused: true } },
      { isHome: false, isPlan: true, matchId: "lea" },
    );
    expect(shown()).toEqual(["paused"]);
  });

  it("keeps how YOVLO is doing off the other screens", async () => {
    await show({ automation: { paused: true } }, { isHome: false });
    expect(shown()).toEqual([]);
  });
});
