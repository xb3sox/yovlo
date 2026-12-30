import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { storage as browserStorage } from "wxt/utils/storage";

import { fakeSecrets as secrets, resetFakeSecrets } from "./secrets.fake";
import { KEYS, MODES, modeOf, storage } from "./storage";

import type { Actions, Settings } from "./storage";

vi.mock("./secrets", () => import("./secrets.fake"));

/** Autopilot as every version up to 0.4 saved it. */
const OLD_AUTOPILOT: Actions = {
  swipe: "auto",
  chat: "auto",
  followUp: "auto",
  askOut: "ask",
};

/** Saved by the old version in both places: chrome.storage and the panel's own store. */
const upgrade = async (actions: Actions, more: Partial<Settings> = {}) => {
  await browserStorage.setItem(`local:${KEYS.settings}`, {
    onboarded: true,
    actions,
    ...more,
  });
  secrets.guarded = { actions };
};

const inChromeStorage = async () =>
  (await browserStorage.getItem<Settings>(`local:${KEYS.settings}`))?.actions;
const notice = () =>
  browserStorage.getItem<boolean>(`local:${KEYS.swipeNotice}`);

describe("auto-swipe is gone", () => {
  beforeEach(() => {
    fakeBrowser.reset();
    resetFakeSecrets();
  });

  it("goes off in both copies and stays off", async () => {
    await upgrade(OLD_AUTOPILOT);
    await storage.getSavedSettings();
    // A second read heals chrome.storage from the panel's copy.
    const again = await storage.getSavedSettings();

    expect(again.actions.swipe).toBe("off");
    expect((await inChromeStorage())?.swipe).toBe("off");
    expect(secrets.guarded?.actions?.swipe).toBe("off");
  });

  it("leaves Autopilot users on Autopilot", async () => {
    await upgrade(OLD_AUTOPILOT);
    const { actions } = await storage.getSavedSettings();
    expect(modeOf(actions)).toBe("autopilot");
    expect(actions).toEqual({ ...OLD_AUTOPILOT, swipe: "off" });
    expect(MODES.autopilot.swipe).toBe("off");
  });

  it("is off in the Tinder tab before the panel ever opened", async () => {
    await upgrade(OLD_AUTOPILOT);
    secrets.trusted = false;
    expect((await storage.getSettings()).actions.swipe).toBe("off");
    expect((await storage.getSavedSettings()).actions.swipe).toBe("off");
  });

  it("says so once, and never again after it was closed", async () => {
    await upgrade(OLD_AUTOPILOT);
    await storage.getSavedSettings();
    expect(await notice()).toBe(true);

    await storage.setSwipeNotice(false);
    await storage.getSavedSettings();
    await storage.setSettings({ actions: MODES.autopilot });
    await storage.getSavedSettings();
    expect(await notice()).toBe(false);
  });

  it("says nothing to people who never used it", async () => {
    await upgrade({ ...OLD_AUTOPILOT, swipe: "off" });
    await storage.getSavedSettings();
    expect(await notice()).toBeNull();
  });
});

describe("likes that were on before they liked everyone", () => {
  /** Their yes was to one a minute, minus deal-breakers and other goals. */
  const OLD_LIKES: Actions = { ...MODES.copilot, like: "auto" };

  beforeEach(() => {
    fakeBrowser.reset();
    resetFakeSecrets();
  });

  it("go off once in both copies, and say so", async () => {
    await upgrade(OLD_LIKES, { likesPerDay: 60 });
    await storage.setLikeState({ why: { "@goal": 2, smoker: 1 } });
    const settings = await storage.getSavedSettings();

    expect(settings.actions).toEqual(MODES.copilot);
    expect(await inChromeStorage()).toEqual(MODES.copilot);
    expect(secrets.guarded?.actions).toEqual(MODES.copilot);
    expect(await notice()).toBe(true);
    expect(settings.likesPerDay).toBe(60);
    expect((await storage.getLikeState()).why).toEqual({});
  });

  it("are off in the Tinder tab before the panel ever opened", async () => {
    await upgrade(OLD_LIKES);
    secrets.trusted = false;
    expect((await storage.getSettings()).actions.like).toBeUndefined();
  });

  it("leave automatic replies on", async () => {
    await upgrade({ ...MODES.autopilot, like: "auto" });
    expect((await storage.getSavedSettings()).actions).toEqual(MODES.autopilot);
  });

  it("stay on after a new yes, also through a heal from the panel's copy", async () => {
    await upgrade(OLD_LIKES);
    await storage.getSavedSettings();
    await storage.setSwipeNotice(false);
    await storage.setSettings({ actions: OLD_LIKES, likeWho: "everyone" });
    // The Tinder tab's copy loses both: the panel's own one puts them back.
    await browserStorage.setItem(`local:${KEYS.settings}`, {
      onboarded: true,
      actions: MODES.copilot,
    });
    expect(await storage.getSavedSettings()).toMatchObject({
      actions: { like: "auto" },
      likeWho: "everyone",
    });
    expect(await notice()).toBe(false);
  });

  it("picking who gets a like turns nothing on", async () => {
    await upgrade(MODES.copilot);
    await storage.setSettings({ likeWho: "myType" });
    const { actions } = await storage.getSavedSettings();
    expect(actions.like).toBeUndefined();
    expect(await notice()).toBeNull();
  });
});
