import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { storage as browserStorage } from "wxt/utils/storage";

import { fakeSecrets as secrets, resetFakeSecrets } from "./secrets.fake";
import {
  KEYS,
  MODES,
  oneSwitch,
  sendsReplies,
  storage,
  withReplies,
} from "./storage";

import type { Actions, Level, Settings } from "./storage";

vi.mock("./secrets", () => import("./secrets.fake"));

const LEVELS: Level[] = ["auto", "ask", "off"];
const AUDIENCES: Settings["autoTo"][] = ["both", "new", "replies"];
const EVERY = LEVELS.flatMap((chat) =>
  LEVELS.flatMap((followUp) =>
    LEVELS.flatMap((askOut) =>
      AUDIENCES.flatMap((autoTo) =>
        ([undefined, "auto"] as const).map((like) => ({
          autoTo,
          actions: {
            swipe: "off",
            chat,
            followUp,
            askOut,
            ...(like && { like }),
          } satisfies Actions,
        })),
      ),
    ),
  ),
);

describe("one switch for every saved choice", () => {
  it("only turns auto into ask: never on, and Off stays off", () => {
    for (const saved of EVERY) {
      const { actions, autoTo } = oneSwitch(saved);
      for (const key of ["chat", "followUp", "askOut"] as const) {
        const was = saved.actions[key];
        const allowed = was === "auto" ? ["auto", "ask"] : [was];
        expect(allowed).toContain(actions[key]);
      }
      expect(actions.like).toBe(saved.actions.like);
      expect(actions.askOut).not.toBe("auto");
      expect(autoTo).toBe("both");
    }
  });

  it("keeps sending only where all of it was on, for everyone", () => {
    for (const saved of EVERY) {
      const wasOn =
        saved.actions.chat === "auto" &&
        saved.actions.followUp === "auto" &&
        saved.autoTo === "both";
      const next = oneSwitch(saved);
      expect(sendsReplies(next)).toBe(wasOn);
      expect(next.actions.chat === "auto").toBe(wasOn);
      expect(next.actions.followUp === "auto").toBe(wasOn);
      // A second read changes nothing more.
      expect(oneSwitch(next)).toEqual(next);
    }
  });

  it("the switch leaves likes and date invites alone", () => {
    const off: Actions = { ...MODES.copilot, askOut: "off", like: "auto" };
    const on = withReplies(off, true);
    expect(on).toEqual({ ...off, chat: "auto", followUp: "auto" });
    expect(withReplies(on, false)).toEqual(off);
  });
});

/** As an older version saved it: chrome.storage and the panel's own store. */
const upgrade = async (actions: Actions, autoTo: Settings["autoTo"]) => {
  await browserStorage.setItem(`local:${KEYS.settings}`, {
    onboarded: true,
    actions,
    autoTo,
  });
  secrets.guarded = { actions };
};
const stored = async () =>
  browserStorage.getItem<Settings>(`local:${KEYS.settings}`);
const notice = () =>
  browserStorage.getItem<boolean>(`local:${KEYS.repliesNotice}`);

describe("upgrading", () => {
  beforeEach(() => {
    fakeBrowser.reset();
    resetFakeSecrets();
  });

  it("new matches only: asks first in both copies, and says so once", async () => {
    await upgrade(MODES.autopilot, "new");
    await storage.getSavedSettings();
    const again = await storage.getSavedSettings();
    expect(again.actions).toEqual(MODES.copilot);
    expect((await stored())?.actions).toEqual(MODES.copilot);
    expect((await stored())?.autoTo).toBe("both");
    expect(secrets.guarded?.actions).toEqual(MODES.copilot);
    expect(await notice()).toBe(true);
    await storage.setRepliesNotice(false);
    await storage.getSavedSettings();
    expect(await notice()).toBe(false);
  });

  it("never widens when it stops halfway", async () => {
    await upgrade(MODES.autopilot, "new");
    // Only the panel's copy was lowered; chrome.storage still has the old one.
    secrets.guarded = { actions: MODES.copilot };
    expect((await storage.getSavedSettings()).actions).toEqual(MODES.copilot);
  });

  it("is lowered in the Tinder tab before the panel ever opened", async () => {
    await upgrade({ ...MODES.autopilot, askOut: "auto" }, "replies");
    secrets.trusted = false;
    expect((await storage.getSavedSettings()).actions).toEqual(MODES.copilot);
    expect(await notice()).toBeNull();
  });

  it("full Autopilot stays on, without a word", async () => {
    await upgrade(MODES.autopilot, "both");
    expect((await storage.getSavedSettings()).actions).toEqual(MODES.autopilot);
    expect(await notice()).toBeNull();
  });

  it("an audience alone was never automatic: nothing to say", async () => {
    await upgrade(MODES.copilot, "new");
    await storage.getSavedSettings();
    expect((await stored())?.autoTo).toBe("both");
    expect(await notice()).toBeNull();
  });
});
