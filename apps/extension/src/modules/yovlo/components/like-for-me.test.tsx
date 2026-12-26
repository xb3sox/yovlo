// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";

import en from "../../../../../../packages/i18n/src/translations/en/extension.json" with { type: "json" };
import { checkDone } from "../lib/checked.fake";
import { dayOf } from "../lib/likes";
import { MODES, storage } from "../lib/storage";
import { NavContext } from "./panel/kit";
import { LikeForMe } from "./panel/like-for-me";
import { Notices } from "./panel/notices";

import type { Actions, LikeState } from "../lib/storage";
import type { Nav } from "./panel/kit";
import type { Root } from "react-dom/client";

/** The real English text, without loading the i18n runtime. */
vi.mock("@workspace/i18n", async (original) => ({
  ...(await original<object>()),
  useTranslation: () => ({
    t: (key: string, values: Record<string, unknown> = {}) => {
      const text = key
        .split(".")
        .reduce<unknown>(
          (at, part) => (at as Record<string, unknown> | undefined)?.[part],
          en,
        );
      return typeof text === "string"
        ? text.replace(/\{\{(\w+)\}\}/g, (_, name: string) =>
            String(values[name]),
          )
        : key;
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
  tab: "chats",
  detail: null,
  go: () => undefined,
  open: () => undefined,
  back: () => undefined,
};
const NOW = new Date(2026, 11, 27, 12).getTime();

let root: Root;
let host: HTMLElement;
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

const show = async (
  actions: Actions,
  {
    state = {},
    allowed = true,
  }: { state?: Partial<LikeState>; allowed?: boolean } = {},
) => {
  await storage.setSettings({ actions, onboarded: true });
  await storage.setKillSwitches({ automation: allowed, photos: true });
  await storage.setAutoRegion(allowed);
  await storage.setLikeState(state);
  await checkDone();
  await act(async () =>
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <NavContext.Provider value={nav}>
          <Notices isHome />
          <LikeForMe />
        </NavContext.Provider>
      </QueryClientProvider>,
    ),
  );
  await wait(500);
};
const toggle = () => host.querySelector<HTMLElement>('[role="switch"]');
const button = (name: string) =>
  [...host.querySelectorAll("button")].find((b) => b.textContent === name);
const click = async (el?: HTMLElement | null) => {
  await act(async () => el?.click());
  await wait(500);
};
/** What was saved: it runs only once the background's safety check is done. */
const saved = async () => (await storage.getSavedSettings()).actions.like;
const ON: Actions = { ...MODES.copilot, like: "auto" };

describe("the Like for me switch", () => {
  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("chrome", fakeBrowser);
    vi.useFakeTimers({ now: NOW, shouldAdvanceTime: true });
    fakeBrowser.reset();
    vi.spyOn(fakeBrowser.tabs, "query").mockImplementation((() =>
      Promise.resolve([{ url: "https://tinder.com/app/recs" }])) as never);
    host = document.body.appendChild(document.createElement("div"));
    root = createRoot(host);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("is off, and turns on only after the risk tick", async () => {
    await show(MODES.copilot);
    expect(toggle()?.getAttribute("aria-checked")).toBe("false");
    await click(toggle());
    expect(host.textContent).toContain("Tinder may limit or ban your account");
    expect(await saved()).toBeUndefined();
    expect(button(en.mode.autoOn)?.disabled).toBe(true);
    await click(host.querySelector<HTMLElement>('[role="checkbox"]'));
    await click(button(en.mode.autoOn));
    expect(await saved()).toBe("auto");
    await checkDone();
    expect(await storage.getSettings()).toMatchObject({
      riskAccepted: true,
      actions: { ...MODES.copilot, like: "auto" },
    });
  });

  it("stays off after Not now", async () => {
    await show(MODES.copilot);
    await click(toggle());
    await click(button(en.mode.notNow));
    expect(await saved()).toBeUndefined();
    expect(toggle()?.getAttribute("aria-checked")).toBe("false");
  });

  it("turns off with one tap and leaves Autopilot as it was", async () => {
    await show({ ...MODES.autopilot, like: "auto" });
    await click(toggle());
    expect((await storage.getSettings()).actions).toEqual(MODES.autopilot);
  });

  it("shows today's count and why it waits; yesterday's is gone", async () => {
    const today = { day: dayOf(NOW), likes: 25, skips: 3 };
    await show(ON, { state: { ...today, status: "done" } });
    expect(host.textContent).toContain("25 of 25 likes today · Done for today");
    await act(async () => storage.setLikeState({ day: "yesterday" }));
    await wait(500);
    expect(host.textContent).toContain("0 of 25 likes today");
  });

  it("never says Autopilot is on for likes alone", async () => {
    await show(ON);
    expect(toggle()?.getAttribute("aria-checked")).toBe("true");
    expect(host.textContent).not.toContain(en.status.autopilotLine);
    expect(host.textContent).not.toContain(en.status.customLine);
  });

  it("is not there where automatic actions are not offered", async () => {
    await show(ON, { allowed: false });
    expect(toggle()).toBeNull();
  });
});
