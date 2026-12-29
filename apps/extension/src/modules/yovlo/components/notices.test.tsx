// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { storage as browserStorage } from "wxt/utils/storage";

import * as messaging from "~/lib/messaging";

import en from "../../../../../../packages/i18n/src/translations/en/extension.json" with { type: "json" };
import { AiNeedContext } from "../lib/ai-need";
import { checkDone } from "../lib/checked.fake";
import { fakeLocks } from "../lib/locks.fake";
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
  useAccount: () => ({ user: signedIn.user, cloudAi: false }),
  useSignedIn: () => ({ user: signedIn.user, isOffline: false }),
}));
vi.mock("~/config/app", async (original) => {
  const { appConfig } = await original<{ appConfig: object }>();
  return { appConfig: { ...appConfig, url: "https://yovlo.test" } };
});
vi.mock("~/lib/messaging", async (original) => ({
  ...(await original<object>()),
}));
const signedIn = vi.hoisted(() => ({ user: null as { id: string } | null }));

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

  /** Tinder is open, and its tab answers (or not). */
  const tinderAnswers = (answers: boolean) => {
    vi.spyOn(fakeBrowser.tabs, "query").mockImplementation((() =>
      Promise.resolve([
        { id: 7, url: "https://tinder.com/app/recs", status: "complete" },
      ])) as never);
    vi.stubGlobal("chrome", {
      ...fakeBrowser,
      tabs: {
        ...fakeBrowser.tabs,
        query: fakeBrowser.tabs.query,
        reload,
      },
    });
    vi.spyOn(messaging, "sendMessage").mockImplementation(() =>
      answers ? Promise.resolve(true) : Promise.reject(new Error("no one")),
    );
  };
  const reload = vi.fn<(id: number) => Promise<void>>(() => Promise.resolve());

  it("a silent tab's old logged-out note does not hide Refresh", async () => {
    tinderAnswers(false);
    vi.spyOn(fakeBrowser.tabs, "query").mockImplementation((() =>
      Promise.resolve([
        { id: 7, url: "https://tinder.com/", status: "complete" },
      ])) as never);
    vi.stubGlobal("chrome", {
      ...chrome,
      tabs: { ...chrome.tabs, query: fakeBrowser.tabs.query },
    });
    await show({ tinderLoggedOut: true });
    expect(host.textContent).toContain(en.status.silent);
    expect(host.textContent).not.toContain(en.status.loggedOut);
  });

  it("Refresh leaves a Tinder tab that answers alone", async () => {
    reload.mockClear();
    tinderAnswers(false);
    await show();
    // Another Tinder tab, a healthy one, was used in the meantime.
    tinderAnswers(true);
    const button = [...host.querySelectorAll("button")].find(
      (b) => b.textContent === en.status.refresh,
    );
    expect(button).toBeDefined();
    await act(async () => button?.click());
    await wait(100);
    expect(reload).not.toHaveBeenCalled();
  });

  it.each([true, false])(
    "a silent Tinder tab gets a refresh button (on Chats: %s)",
    async (isHome) => {
      tinderAnswers(false);
      await show({}, { isHome });
      expect(host.textContent).toContain(en.status.silent);
      const button = [...host.querySelectorAll("button")].find(
        (b) => b.textContent === en.status.refresh,
      );
      await act(async () => button?.click());
      await wait(100);
      expect(reload).toHaveBeenCalledWith(7);
      // It answers again: nothing left to say.
      tinderAnswers(true);
      await wait(6000);
      expect(host.textContent).not.toContain(en.status.silent);
    },
  );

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

  describe("the offer to link the dashboard", () => {
    const DASHBOARD = "https://yovlo.test/dashboard";
    const offer = () => host.textContent.includes(en.settings.syncOffer);
    const press = async (name: string) => {
      const el = [...host.querySelectorAll("button")].find((b) =>
        [b.textContent, b.ariaLabel].includes(name),
      );
      await act(async () => el?.click());
      await wait(500);
    };
    beforeEach(() => {
      signedIn.user = { id: "user-1" };
      vi.stubGlobal(
        "navigator",
        Object.assign(Object.create(navigator), { locks: fakeLocks() }),
      );
      tinderTabs([DASHBOARD]);
    });
    afterEach(() => {
      signedIn.user = null;
    });

    it("syncs only after the tap, and says what goes up", async () => {
      await show();
      expect(offer()).toBe(true);
      expect(host.textContent).toContain(en.settings.syncDesc);
      expect((await storage.getSettings()).cloudSync).toBe(false);
      await press(en.settings.syncOn);
      expect(await storage.getSettings()).toMatchObject({
        cloudSync: true,
        cloudSyncFor: "user-1",
      });
      expect(offer()).toBe(false);
    });

    it("stays closed", async () => {
      await show();
      await press(en.account.dismiss);
      expect(offer()).toBe(false);
      expect((await storage.getSettings()).cloudSync).toBe(false);
      expect(await browserStorage.getItem("local:syncOfferClosed")).toBe(true);
    });

    it.each([
      ["another page is open", {}, ["https://yovlo.test/pricing"]],
      ["another site is open", {}, ["https://example.com/dashboard"]],
      ["the draft needs an AI first", { aiOk: false }, [DASHBOARD]],
      ["sync was turned off by hand", { syncOfferClosed: true }, [DASHBOARD]],
    ])("is not there while %s", async (_, more, tabs) => {
      tinderTabs(tabs);
      await show(more);
      expect(offer()).toBe(false);
    });

    it("is not there without an account", async () => {
      signedIn.user = null;
      await show();
      expect(offer()).toBe(false);
    });
  });
});
