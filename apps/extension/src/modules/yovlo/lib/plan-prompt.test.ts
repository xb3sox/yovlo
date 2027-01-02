import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";

import { draftFor } from "./ai";
import { checkDone } from "./checked.fake";
import { chatResult } from "./llm";
import { storage } from "./storage";

import type * as Llm from "./llm";
import type { Conversation } from "./storage";

// Settings here are written as the panel/background (extension pages).
vi.mock("./secrets", () => import("./secrets.fake"));
vi.mock("./llm", async (original) => ({
  ...(await original<typeof Llm>()),
  chatResult: vi.fn<typeof Llm.chatResult>(),
}));

const chat = (category?: "stale"): Conversation => ({
  matchId: "m1",
  name: "Sam",
  messages: [
    { role: "me", content: "hey" },
    { role: "them", content: "drink Friday at 8?" },
  ],
  updatedAt: Date.now(),
  ...(category && { triage: { category, reason: "", at: 0 } }),
});

const systemOf = async (...args: Parameters<typeof draftFor>) => {
  vi.mocked(chatResult).mockResolvedValue({ text: "haha tell me more" });
  await draftFor(...args);
  return vi.mocked(chatResult).mock.calls[0]![0].system;
};
const NO_PLANS = "Never suggest, hint at, accept or set a meeting, day or time";

describe("ordinary replies set no plans", () => {
  beforeEach(() => {
    fakeBrowser.reset();
    vi.mocked(chatResult).mockReset();
  });

  it("says so for a reply, an opener and a follow-up", async () => {
    expect(await systemOf(chat())).toContain(NO_PLANS);
    vi.mocked(chatResult).mockReset();
    expect(await systemOf({ ...chat(), messages: [] })).toContain(NO_PLANS);
    vi.mocked(chatResult).mockReset();
    expect(await systemOf(chat("stale"))).toContain(NO_PLANS);
  });

  it("says so when writing three options", async () => {
    const system = await systemOf(chat(), "auto", undefined, true);
    expect(system).toContain(NO_PLANS);
  });

  it("leaves it out when the user asks for a date", async () => {
    expect(await systemOf(chat(), "date")).not.toContain(NO_PLANS);
  });
});

describe("cached photo notes in openers", () => {
  const photoNote = "copper telescope";
  const thread = { ...chat(), messages: [], photoNote };

  beforeEach(async () => {
    fakeBrowser.reset();
    vi.mocked(chatResult).mockReset();
    await storage.setSettings({ usePhotos: true });
    await storage.setKillSwitches({ automation: true, photos: true });
    await checkDone();
  });

  it.each(["user", "remote", "neither"])(
    "respects a stop by %s",
    async (stop) => {
      if (stop === "user") await storage.setSettings({ usePhotos: false });
      if (stop === "remote")
        await storage.setKillSwitches({ automation: true, photos: false });
      await systemOf(thread);
      for (const [{ system, prompt, photoBased }] of vi.mocked(chatResult).mock
        .calls) {
        expect(photoBased).toBe(stop === "neither");
        expect(system.includes(photoNote)).toBe(stop === "neither");
        expect(prompt.includes(photoNote)).toBe(stop === "neither");
      }
    },
  );

  it("stops a photo-based retry after opt-out", async () => {
    vi.mocked(chatResult).mockImplementation(async () => {
      await storage.setSettings({ usePhotos: false });
      return { text: "I'd love to visit the private bakery" };
    });
    await draftFor(thread);
    expect(chatResult).toHaveBeenCalledTimes(1);
  });
});
