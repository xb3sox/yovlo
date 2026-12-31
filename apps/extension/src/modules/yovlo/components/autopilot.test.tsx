// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";

import en from "../../../../../../packages/i18n/src/translations/en/extension.json" with { type: "json" };
import { AiNeedContext } from "../lib/ai-need";
import { checkDone } from "../lib/checked.fake";
import { SKIP_AGE, dayOf } from "../lib/likes";
import { MODES, storage } from "../lib/storage";
import { Dock } from "./panel/dock";
import { NavContext } from "./panel/kit";
import { Notices } from "./panel/notices";
import { Autopilot } from "./screens/autopilot";

import type { Actions, LikeState, Settings } from "../lib/storage";
import type { Taste } from "../lib/taste";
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

const opened: unknown[] = [];
const nav: Nav = {
  detail: null,
  home: () => undefined,
  open: (detail) => void opened.push(detail),
  back: () => undefined,
};
const READY = {
  need: null,
  canTry: false,
  freeDrafts: null,
  canSendAlone: true,
  writesOnOpen: true,
  plusOnSale: false,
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
    canSendAlone = true,
    paused = false,
    settings = {},
  }: {
    state?: Partial<LikeState>;
    allowed?: boolean;
    canSendAlone?: boolean;
    paused?: boolean;
    settings?: Partial<Settings>;
  } = {},
) => {
  await storage.setSettings({
    actions,
    onboarded: true,
    // Said yes to with this version's switch.
    ...(actions.like && { likeWho: "everyone" }),
    ...settings,
  });
  await storage.setKillSwitches({ automation: allowed, photos: true });
  await storage.setAutoRegion(allowed);
  await storage.setLikeState(state);
  await storage.setAutomation({ paused });
  await checkDone();
  await act(async () =>
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <NavContext.Provider value={nav}>
          <AiNeedContext.Provider value={{ ...READY, canSendAlone }}>
            <Notices isHome isAutopilot />
            <Dock />
            <Autopilot />
          </AiNeedContext.Provider>
        </NavContext.Provider>
      </QueryClientProvider>,
    ),
  );
  await wait(500);
};
const switchOf = (id: string) =>
  [...host.querySelectorAll<HTMLElement>('[role="switch"]')].find(
    (el) => el.id === id || el.parentElement?.querySelector(`#${id}`),
  );
const toggle = () => switchOf("like-people");
const replies = () => switchOf("send-replies");
const dock = () => host.querySelector("[data-dock] button")?.textContent;
/** The sheet opens over the page, outside of it. */
const sheet = () => document.querySelector('[data-slot="sheet-content"]');
const button = (name: string) =>
  [...document.querySelectorAll("button")].find(
    (b) => b.textContent.trim() === name,
  );
const click = async (el?: HTMLElement | null) => {
  await act(async () => el?.click());
  await wait(500);
};
/** What was saved: it runs only once the background's safety check is done. */
const saved = async () => (await storage.getSavedSettings()).actions.like;
const ON: Actions = { ...MODES.copilot, like: "auto" };

/** Always passed on smokers, liked everyone else. */
const learned = (swipes: number, passed: number): Taste => ({
  swipes,
  likes: swipes - passed,
  counts: {
    "Smoking: Smoker": { like: 0, pass: passed },
    Coffee: { like: swipes - passed, pass: 0 },
  },
});

/** Tinder's words as the panel quotes them, in order beside any language. */
const quoted = (trait: string) => en.like.trait.replace("{{trait}}", trait);

const perDay = async () => (await storage.getSettings()).likesPerDay;

describe("the Autopilot page", () => {
  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("chrome", fakeBrowser);
    vi.useFakeTimers({ now: NOW, shouldAdvanceTime: true });
    fakeBrowser.reset();
    fakeBrowser.permissions.getAll = async () => ({
      permissions: [],
      origins: [],
    });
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
    expect(sheet()?.textContent).toContain(
      "Tinder may limit or ban your account",
    );
    expect(sheet()?.textContent).toContain(
      "Likes everyone Tinder shows you: up to 25 a day, 5 a minute.",
    );
    expect(await saved()).toBeUndefined();
    expect(button(en.mode.autoOn)?.disabled).toBe(true);
    await click(sheet()?.querySelector<HTMLElement>('[role="checkbox"]'));
    await click(button(en.mode.autoOn));
    expect(await saved()).toBe("auto");
    await checkDone();
    expect(await storage.getSettings()).toMatchObject({
      riskAccepted: true,
      actions: { ...MODES.copilot, like: "auto" },
      likeWho: "everyone",
      manyLikes: false,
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

  const number = () => host.querySelector<HTMLInputElement>("#likes-per-day")!;
  const type = async (text: string) => {
    await act(async () => {
      number().focus();
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )?.set?.call(number(), text);
      number().dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => number().blur());
    await wait(500);
  };
  const radio = (group: string, name: string) =>
    [
      ...host.querySelectorAll<HTMLElement>(
        `[role="radiogroup"][aria-label="${group}"] [role="radio"]`,
      ),
    ].find((el) => el.textContent === name);
  const isPicked = (group: string, name: string) =>
    radio(group, name)?.getAttribute("aria-checked") === "true";

  it("likes everyone at up to 5 a minute, until the user picks another", async () => {
    await show(ON);
    expect(isPicked(en.like.who, en.like.everyone)).toBe(true);
    expect(isPicked(en.like.perMinute, "5")).toBe(true);
    await click(radio(en.like.perMinute, "1"));
    expect(sheet()).toBeNull();
    expect((await storage.getSettings()).likesPerMinute).toBe(1);
    expect(isPicked(en.like.perMinute, "1")).toBe(true);
    // The rules it once skipped people for are not here any more.
    expect(host.textContent).not.toMatch(/deal-breaker|looking for/i);
    expect(host.textContent).toContain(en.like.ageDistance);
  });

  it("15 a minute asks for the same yes as many likes, once for both", async () => {
    await show(ON, { settings: { riskAccepted: true } });
    await click(radio(en.like.perMinute, "15"));
    expect(sheet()?.textContent).toContain("Up to 15 likes a minute?");
    expect(sheet()?.textContent).toContain(en.like.moreWarn);
    await click(button(en.mode.notNow));
    expect(await storage.getSettings()).toMatchObject({
      likesPerMinute: 5,
      manyLikes: false,
    });
    await click(radio(en.like.perMinute, "15"));
    await click(button("Like up to 15 a minute"));
    expect(await storage.getSettings()).toMatchObject({
      likesPerMinute: 15,
      manyLikes: true,
    });
    await type("60");
    expect(sheet()).toBeNull();
    expect(await perDay()).toBe(60);
  });

  it("an old yes to many likes does not cover a faster pace", async () => {
    await show(MODES.copilot, {
      settings: { manyLikes: true, riskAccepted: true },
    });
    await click(toggle());
    await click(button(en.mode.autoOn));
    await checkDone();
    await click(radio(en.like.perMinute, "15"));
    expect(sheet()?.textContent).toContain("Up to 15 likes a minute?");
    expect((await storage.getSettings()).likesPerMinute).toBe(5);
  });

  it("picked fast while off, turning on asks with that pace", async () => {
    // An older yes to many likes was for one a minute.
    await show(MODES.copilot, { settings: { manyLikes: true } });
    await click(radio(en.like.perMinute, "15"));
    expect(sheet()).toBeNull();
    await click(toggle());
    expect(sheet()?.textContent).toContain("up to 25 a day, 15 a minute");
    expect(sheet()?.textContent).toContain(en.like.moreWarn);
    await click(sheet()?.querySelector<HTMLElement>('[role="checkbox"]'));
    await click(button(en.mode.autoOn));
    expect(await storage.getSettings()).toMatchObject({ manyLikes: true });
  });

  describe("my type", () => {
    const pickMyType = () => click(radio(en.like.who, en.like.myType));

    it("says how it learns, and where that stays, the moment it is picked", async () => {
      await show(MODES.copilot);
      expect(host.textContent).not.toContain("swipe yourself");
      await pickMyType();
      expect((await storage.getSettings()).likeWho).toBe("myType");
      expect(host.textContent).toContain(
        "Open profiles and swipe yourself: 0 of 20. Until then it likes everyone. What it learns stays on this device.",
      );
      expect(button(en.like.forget)).toBeUndefined();
      // Turning it on keeps that pick, and says what it skips.
      await click(toggle());
      expect(sheet()?.textContent).toContain("except what you always skip");
      await click(sheet()?.querySelector<HTMLElement>('[role="checkbox"]'));
      await click(button(en.mode.autoOn));
      await checkDone();
      expect(await storage.getSettings()).toMatchObject({
        likeWho: "myType",
        actions: { like: "auto" },
      });
    });

    it("names what it skips, and forgets with one tap and an Undo", async () => {
      const taste = learned(42, 12);
      await storage.setTaste(taste);
      await show(ON, { settings: { likeWho: "myType" } });
      expect(host.textContent).toContain(
        `Learned from 42 of your swipes. Skips ${quoted("Smoking: Smoker")}.`,
      );
      await click(button(en.like.forget));
      expect(host.textContent).toContain("0 of 20");
      expect((await storage.getTaste()).swipes).toBe(0);
      await click(button(en.chat.undoChoice));
      expect(await storage.getTaste()).toEqual(taste);
      expect(button(en.like.forget)).toBeDefined();
    });

    it("forgets today's reasons too, but not an age", async () => {
      const why = { "Smoking: Smoker": 3, [SKIP_AGE]: 1 };
      await storage.setTaste(learned(42, 12));
      await storage.setLikeState({ day: dayOf(), skips: 4, why });
      await show(ON, { settings: { likeWho: "myType" } });
      await click(button(en.like.forget));
      expect((await storage.getLikeState()).why).toEqual({ [SKIP_AGE]: 1 });
      expect(host.textContent).not.toContain("Smoker");
      await click(button(en.chat.undoChoice));
      expect((await storage.getLikeState()).why).toEqual(why);
    });

    it("the same button forgets and undoes, so the keyboard never loses it", async () => {
      await storage.setTaste(learned(42, 12));
      await show(ON, { settings: { likeWho: "myType" } });
      const forget = button(en.like.forget)!;
      await click(forget);
      await click(button(en.chat.undoChoice));
      expect(button(en.like.forget)).toBe(forget);
      // And again: it brings back what was forgotten last.
      await click(forget);
      expect((await storage.getTaste()).swipes).toBe(0);
      expect(button(en.chat.undoChoice)).toBe(forget);
    });

    it("says that swipes don't count while paused", async () => {
      const settings = { likeWho: "myType" } as const;
      await show(MODES.copilot, { paused: true, settings });
      expect(host.textContent).toContain(
        "Paused, so your swipes don't count yet: 0 of 20.",
      );
      expect(host.textContent).not.toContain("swipe yourself");
    });

    it("says so when nothing is clear, and starts over from an old version's", async () => {
      await storage.setTaste(learned(40, 2));
      await show(ON, { settings: { likeWho: "myType" } });
      expect(host.textContent).toContain("No clear pattern yet");
      await act(async () =>
        storage.setTaste({ ...learned(90, 40), hidden: [] } as Taste),
      );
      await wait(500);
      expect(host.textContent).toContain("0 of 20");
    });
  });

  it.each(["waiting", "running"] as const)(
    "says it is paused, not that Tinder has to be open: %s",
    async (status) => {
      await show(ON, { state: { status }, paused: true });
      expect(host.textContent).toContain("likes today · Paused");
      expect(host.textContent).not.toContain(en.like.waiting);
    },
  );

  it("the day's end keeps its own words while paused", async () => {
    await show(ON, { state: { status: "outOfLikes" }, paused: true });
    expect(host.textContent).toContain(en.like.outOfLikes);
  });

  it("turning it on ends the notice that it is off", async () => {
    await storage.setSwipeNotice(true);
    await show(MODES.copilot);
    expect(host.textContent).toContain(en.swipeOff.title);
    await click(toggle());
    await click(sheet()?.querySelector<HTMLElement>('[role="checkbox"]'));
    await click(button(en.mode.autoOn));
    await checkDone();
    await wait(500);
    expect((await storage.getSettings()).actions.like).toBe("auto");
    expect(host.textContent).not.toContain(en.swipeOff.title);
  });

  it("says it waits for the user, while Tinder is in their hands", async () => {
    await show(ON, { state: { status: "yours" } });
    expect(host.textContent).toContain(
      "likes today · Waiting for you on Tinder",
    );
  });

  it("says why people were skipped, in the profile's own words", async () => {
    const why = { "Smoking: Smoker": 3, Clubbing: 1, [SKIP_AGE]: 2 };
    const today = { day: dayOf(NOW), likes: 4, skips: 6, why };
    await show(ON, { state: { ...today, status: "running" } });
    expect(host.textContent).toContain(
      `Skipped today: ${quoted("Smoking: Smoker")} 3 · under 18 2 · ${quoted("Clubbing")} 1`,
    );
    await act(async () => storage.setLikeState({ day: "yesterday" }));
    await wait(500);
    expect(host.textContent).not.toContain("Skipped today");
  });

  it("says when too many skips ended the day, not that it is done", async () => {
    const today = { day: dayOf(NOW), likes: 4, skips: 75 };
    await show(ON, {
      state: { ...today, status: "done" },
      settings: { likeWho: "myType" },
    });
    expect(host.textContent).toContain(en.like.skippedOut);
    expect(host.textContent).not.toContain(en.like.done);
  });

  const step = (name: string) =>
    host.querySelector<HTMLElement>(`[aria-label="${name}"]`);

  it("the user sets how many likes a day, and a higher number goes on", async () => {
    const today = { day: dayOf(NOW), likes: 10, skips: 0 };
    await show(ON, { state: { ...today, status: "done" } });
    expect(number().value).toBe("25");
    await type("10");
    expect(host.textContent).toContain("10 of 10 likes today · Done for today");
    await type("13");
    expect(await perDay()).toBe(13);
    expect(dock()).toContain("10 of 13 likes today");
    expect(host.textContent).not.toContain(en.like.done);
    await click(step(en.like.more));
    expect(await perDay()).toBe(15);
    await click(step(en.like.fewer));
    expect(await perDay()).toBe(10);
  });

  it.each([
    ["١٨", 18],
    ["", 25],
    ["0", 25],
    ["abc", 25],
    ["2.5", 25],
    ["-10", 25],
    ["1e3", 25],
    [" 12 ", 12],
  ])("typed %j reads as %i", async (text, n) => {
    await show(ON);
    await type(text);
    expect(await perDay()).toBe(n);
    expect(number().value).toBe(String(n));
  });

  it("more than 25 asks once, and Not now keeps the number", async () => {
    await show(ON);
    await storage.setSettings({ riskAccepted: true });
    await wait(500);
    await type("60");
    expect(sheet()?.textContent).toContain(en.like.moreWarn);
    expect(await perDay()).toBe(25);
    await click(button(en.mode.notNow));
    expect(await perDay()).toBe(25);
    expect(number().value).toBe("25");
    await type("60");
    await click(button("Like up to 60"));
    expect(await perDay()).toBe(60);
    await type("80");
    expect(await perDay()).toBe(80);
  });

  it("set high while off, turning on asks with that number", async () => {
    await show(MODES.copilot);
    await type("60");
    expect(await perDay()).toBe(60);
    await click(toggle());
    expect(sheet()?.textContent).toContain("up to 60 a day, 5 a minute");
    expect(sheet()?.textContent).toContain(en.like.moreWarn);
    await click(sheet()?.querySelector<HTMLElement>('[role="checkbox"]'));
    await click(button(en.mode.autoOn));
    expect(await storage.getSettings()).toMatchObject({ manyLikes: true });
  });

  it("sends replies only after its own yes, and likes stay off", async () => {
    await show(MODES.copilot);
    await click(replies());
    expect(sheet()?.textContent).toContain(en.autopilot.sendWarn);
    expect(button(en.mode.autoOn)?.disabled).toBe(true);
    await click(sheet()?.querySelector<HTMLElement>('[role="checkbox"]'));
    expect((await storage.getSavedSettings()).actions).toEqual(MODES.copilot);
    await click(button(en.mode.autoOn));
    expect(await storage.getSavedSettings()).toMatchObject({
      actions: MODES.autopilot,
      autoTo: "both",
      riskAccepted: true,
    });
    expect(await saved()).toBeUndefined();
    // One tap back, with likes still as they were.
    await click(replies());
    expect((await storage.getSavedSettings()).actions).toEqual(MODES.copilot);
  });

  it("asks again for the second switch, without the tick", async () => {
    await show(ON);
    await storage.setSettings({ riskAccepted: true });
    await wait(500);
    await click(replies());
    expect(sheet()?.textContent).toContain(en.autopilot.riskDesc);
    expect(sheet()?.querySelector('[role="checkbox"]')).toBeNull();
    await click(button(en.mode.autoOn));
    expect((await storage.getSavedSettings()).actions).toEqual({
      ...MODES.autopilot,
      like: "auto",
    });
  });

  it("without an AI for it, replies can't go on but can go off", async () => {
    await show(MODES.copilot, { canSendAlone: false });
    // Why is said once, with a way on.
    expect(host.textContent?.split(en.autopilot.needsAi)).toHaveLength(2);
    opened.length = 0;
    await click(button(en.autopilot.setUp));
    expect(opened).toEqual([{ screen: "settings", page: "ai" }]);
    await click(replies());
    expect(sheet()).toBeNull();
    await show(MODES.autopilot, { canSendAlone: false });
    expect(dock()).toContain(en.autopilot.off);
    expect(dock()).toContain(en.autopilot.needsAi);
    await click(replies());
    expect((await storage.getSavedSettings()).actions).toEqual(MODES.copilot);
  });

  it.each([
    [MODES.copilot, en.autopilot.off, en.autopilot.draftsOnly],
    [ON, en.autopilot.on, "0 of 25 likes today"],
    [MODES.autopilot, en.autopilot.on, en.autopilot.replies],
    [
      { ...MODES.autopilot, like: "auto" as const },
      en.autopilot.on,
      "0 of 25 likes, replies on",
    ],
    [
      { swipe: "off", chat: "off", followUp: "off", askOut: "off" } as const,
      en.autopilot.off,
      en.autopilot.nothing,
    ],
  ])("the row on Chats says what runs", async (actions, title, line) => {
    await show(actions);
    expect(dock()).toBe(title + line);
    await show(actions, { paused: true });
    expect(dock()).toBe(en.status.paused + en.status.pausedLine);
  });

  it("is not there where automatic actions are not offered", async () => {
    await show({ ...MODES.autopilot, like: "auto" }, { allowed: false });
    // Only drafts, which wait for the user's own Send.
    const switches = [...host.querySelectorAll('[role="switch"]')];
    expect(switches).toEqual([switchOf("write-drafts")]);
    expect(host.querySelector("#likes-per-day")).toBeNull();
    expect(host.textContent).toContain(en.autopilot.regionTitle);
    expect(dock()).toContain(en.autopilot.off);
  });
});
