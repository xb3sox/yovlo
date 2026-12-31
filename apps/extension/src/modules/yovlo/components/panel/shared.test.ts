import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";

import { Message, sendMessage } from "~/lib/messaging";
import { checkDone } from "~/modules/yovlo/lib/checked.fake";
import { MODES, storage } from "~/modules/yovlo/lib/storage";

import { chatInView, showInTinder } from "./shared";

vi.mock(
  "~/modules/yovlo/lib/secrets",
  () => import("~/modules/yovlo/lib/secrets.fake"),
);
vi.mock("~/lib/messaging", async (original) => ({
  ...(await original<object>()),
  sendMessage: vi.fn<(...args: unknown[]) => Promise<boolean>>(() =>
    Promise.resolve(true),
  ),
}));

const LEA = "a".repeat(24);
const NOA = "b".repeat(24);
const chat = (id: string) => `https://tinder.com/app/messages/${id}`;

const TAB = {
  id: 7,
  index: 0,
  windowId: 1,
  active: true,
  highlighted: true,
  pinned: false,
  incognito: false,
};

/** The tab in view beside the panel. */
const inView = (url: string) =>
  vi
    .spyOn(fakeBrowser.tabs, "query")
    .mockImplementation(() => Promise.resolve([{ ...TAB, url }]));

const moved = () =>
  vi.mocked(sendMessage).mock.calls.filter(([m]) => m === Message.OPEN_PATH);

describe("a chat opened in the panel", () => {
  beforeEach(async () => {
    fakeBrowser.reset();
    vi.mocked(sendMessage).mockClear();
    inView(chat(NOA));
  });
  afterEach(() => vi.restoreAllMocks());

  it("opens in the Tinder tab beside it, in place", async () => {
    await showInTinder(LEA);
    expect(moved()).toEqual([[Message.OPEN_PATH, `/app/messages/${LEA}`, 7]]);
  });

  it("does nothing when Tinder already shows it, or is not in view", async () => {
    await showInTinder(NOA);
    inView("https://example.com/");
    expect(await chatInView()).toBe("");
    await showInTinder(LEA);
    expect(moved()).toEqual([]);
  });

  it("never moves Tinder away from a message still to be typed", async () => {
    const outbox = { id: "1", matchId: NOA, text: "Hi", at: Date.now() };
    await storage.setOutbox(outbox);
    await showInTinder(LEA);
    expect(moved()).toEqual([]);

    await storage.setOutbox({ ...outbox, failed: true });
    await showInTinder(LEA);
    expect(moved()).toHaveLength(1);
  });

  it("starts no countdown: automatic replies keep Tinder still", async () => {
    await storage.setSettings({ actions: MODES.autopilot });
    await storage.setKillSwitches({ automation: true, photos: true });
    await storage.setAutoRegion(true);
    await checkDone();
    expect((await storage.getSettings()).actions.chat).toBe("auto");
    await showInTinder(LEA);
    expect(moved()).toEqual([]);

    await storage.setAutomation({ paused: true });
    await showInTinder(LEA);
    expect(moved()).toHaveLength(1);
  });

  it("leaves the swipe page alone while Like for me works on it", async () => {
    await storage.setSettings({
      actions: { ...MODES.copilot, like: "auto" },
      likeWho: "everyone",
    });
    await storage.setKillSwitches({ automation: true, photos: true });
    await storage.setAutoRegion(true);
    await checkDone();
    expect((await storage.getSettings()).actions.like).toBe("auto");
    inView("https://tinder.com/app/recs");
    await showInTinder(LEA);
    expect(moved()).toEqual([]);

    // From a chat there is nothing to interrupt.
    inView(chat(NOA));
    await showInTinder(LEA);
    expect(moved()).toHaveLength(1);
  });
});
