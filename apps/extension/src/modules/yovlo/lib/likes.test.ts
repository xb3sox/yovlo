// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://tinder.com/app/recs"}
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { storage as browserStorage } from "wxt/utils/storage";

import {
  DAILY_LIKES,
  LIKE_GAP_MS,
  dayOf,
  decideCard,
  likeTick,
  likesToday,
} from "./likes";
import { resetFakeSecrets } from "./secrets.fake";
import {
  KEYS,
  MODES,
  isAllOff,
  modeOf,
  sendsReplies,
  storage,
} from "./storage";

vi.mock("./secrets", () => import("./secrets.fake"));

const ANYONE = { boundaries: [], intent: "open" as const };

describe("who gets a like", () => {
  it("likes people, also when the profile says little", () => {
    expect(decideCard("Sara 26\nCoffee and hikes", ANYONE)).toBe("like");
    expect(decideCard("Sara 26", { ...ANYONE, intent: "serious" })).toBe(
      "like",
    );
  });

  it.each([
    ["Smoking\nSocial smoker", "skip"],
    ["Smoking\nNon-smoker", "like"],
    ["I am not a smoker", "like"],
    ["Fan of The Smokers", "like"],
  ])("deal-breaker 'smoker' on %j: %s", (text, choice) => {
    expect(decideCard(text, { ...ANYONE, boundaries: ["smoker"] })).toBe(
      choice,
    );
  });

  // The chips are stored in English; the lines are Tinder's own.
  it.each([
    ["no kids", "Family Plans\nI don’t want children", "skip"],
    ["no kids", "Family Plans\nI want children", "like"],
    ["no kids", "Family Plans\nI have children and want more", "like"],
    ["long distance", "Up for long-distance", "skip"],
    ["long distance", "No long distance please", "like"],
    ["married", "Happily married, just looking", "skip"],
    ["married", "Not married", "like"],
    ["smoker", "Smoking\nSmoker when drinking", "skip"],
    ["smoker", "Smoking\nTrying to quit", "like"],
    ["smoker", "Fumadora social", "skip"],
    ["smoker", "No fumadora", "like"],
    ["smoker", "غير مدخنة", "like"],
    ["long distance", "علاقة عن بُعد", "skip"],
  ])("deal-breaker chip %j on %j: %s", (chip, text, choice) => {
    expect(decideCard(text, { ...ANYONE, boundaries: [chip] })).toBe(choice);
  });

  it("reads a deal-breaker as plain words, never as a pattern", () => {
    const boundaries = ["c++ (daily)"];
    expect(decideCard("I write C++ (daily)", { ...ANYONE, boundaries })).toBe(
      "skip",
    );
    expect(decideCard("I write", { ...ANYONE, boundaries })).toBe("like");
  });

  it("skips scam signs, but not a link", () => {
    expect(decideCard("Ask me about crypto investment", ANYONE)).toBe("skip");
    expect(decideCard("My photos: https://example.com", ANYONE)).toBe("like");
  });

  it.each([
    ["serious", "Short-term fun", "skip"],
    ["serious", "Long-term, open to short", "like"],
    ["casual", "Long-term partner", "skip"],
    ["open", "New friends", "skip"],
  ] as const)("goal %s and 'Looking for %s': %s", (intent, says, choice) => {
    expect(
      decideCard(`Sara 26\nLooking for\n👋\n${says}`, { ...ANYONE, intent }),
    ).toBe(choice);
  });
});

// jsdom lays nothing out: no innerText, and every page counts as hidden.
Object.defineProperty(HTMLElement.prototype, "innerText", {
  configurable: true,
  get(this: HTMLElement) {
    return this.textContent;
  },
});
Object.defineProperty(document, "hidden", { get: () => false });

/** A small Tinder stack that listens to the keys the real one does. */
let cards: string[] = [];
let isOpen = false;
let keys: string[] = [];
let onKey: ((key: string) => void) | null = null;

const draw = () => {
  const [top = ""] = cards;
  document.querySelector("main")!.innerHTML = top
    ? `<img alt=""><pre>${top}${isOpen ? "\nReport Sara" : ""}\nOpen Profile</pre>`
    : "<p>No one new around you</p>";
};

const listen = (e: KeyboardEvent) => {
  keys.push(e.key);
  onKey?.(e.key);
  if (e.key === "ArrowUp") isOpen = true;
  if (e.key === "ArrowDown") isOpen = false;
  if (e.key === "ArrowRight" || e.key === "ArrowLeft") cards.shift();
  draw();
};

/** Runs the clock until `work` is done: saves wait a moment too. */
const run = async (work: unknown) => {
  const left = new Set([work]);
  const end = Promise.resolve(work).finally(() => left.clear());
  while (left.size > 0) await vi.advanceTimersByTimeAsync(50);
  await end;
};
const tick = (isUserBusy = () => false) => run(likeTick(document, isUserBusy));
const state = () => storage.getLikeState();
const popup = (text: string) => {
  const box = document.createElement("div");
  box.setAttribute("role", "dialog");
  box.textContent = text;
  document.body.append(box);
};

describe("Like for me on Tinder's stack", () => {
  beforeEach(async () => {
    fakeBrowser.reset();
    resetFakeSecrets();
    vi.useFakeTimers({ now: new Date(2026, 11, 27, 12) });
    window.history.pushState({}, "", "/app/recs");
    document.body.innerHTML = "<main></main>";
    cards = Array.from({ length: 40 }, (_, i) => `Sara ${i} 26`);
    isOpen = false;
    keys = [];
    onKey = null;
    draw();
    document.body.addEventListener("keydown", listen);
    await run(storage.setKillSwitches({ automation: true, photos: true }));
    await fakeBrowser.storage.local.set({
      autoRegion: { allowed: true, at: Date.now() },
    });
    await browserStorage.setItem(`local:${KEYS.settings}`, {
      actions: { ...MODES.copilot, like: "auto" },
    });
  });
  afterEach(() => {
    document.body.removeEventListener("keydown", listen);
    vi.useRealTimers();
  });

  it("opens one profile, likes it and counts it, without a name", async () => {
    await tick();
    expect(keys).toEqual(["ArrowUp", "ArrowDown", "ArrowRight"]);
    expect(await state()).toMatchObject({ status: "running", likes: 1 });
    expect(JSON.stringify(await state())).not.toContain("Sara");
    expect(await storage.getActivity()).toEqual([]);
  });

  it("leaves a minute between two likes", async () => {
    await tick();
    await tick();
    expect(keys.filter((k) => k === "ArrowRight")).toHaveLength(1);
    expect(await state()).toMatchObject({ status: "running", likes: 1 });
    vi.setSystemTime(Date.now() + LIKE_GAP_MS);
    await tick();
    expect((await state()).likes).toBe(2);
  });

  it("skips a deal-breaker and counts no like", async () => {
    await run(storage.setSettings({ boundaries: ["smoker"] }));
    cards[0] = "Sara 26\nSmoker";
    draw();
    await tick();
    expect(keys.at(-1)).toBe("ArrowLeft");
    expect(await state()).toMatchObject({ likes: 0, skips: 1 });
  });

  it.each([
    ["off", () => storage.setSettings({ actions: MODES.copilot })],
    [
      "off, with Autopilot on",
      () => storage.setSettings({ actions: MODES.autopilot }),
    ],
    ["paused", () => storage.setAutomation({ paused: true })],
    [
      "stopped by the kill switch",
      () => storage.setKillSwitches({ automation: false, photos: true }),
    ],
    [
      "in a country where it is not offered",
      () =>
        fakeBrowser.storage.local.set({
          autoRegion: { allowed: false, at: Date.now() },
        }),
    ],
    [
      "on another Tinder page",
      () => window.history.pushState({}, "", "/app/messages"),
    ],
    ["under a popup", () => popup("It's a match!")],
    [
      "done for the day",
      () => storage.setLikeState({ day: dayOf(), likes: DAILY_LIKES }),
    ],
  ])("presses nothing when %s", async (_, setup) => {
    await run(setup());
    await tick();
    expect(keys).toEqual([]);
  });

  it("keeps its hands off while the user is on the page", async () => {
    await tick(() => true);
    expect(keys).toEqual([]);
    expect((await state()).status).toBe("waiting");
  });

  it("leaves a profile the user opened alone", async () => {
    isOpen = true;
    draw();
    await tick();
    expect(keys).toEqual([]);
  });

  it("a Pause while the profile is open stops the like", async () => {
    onKey = (key) => {
      if (key === "ArrowUp") void storage.setAutomation({ paused: true });
    };
    await tick();
    expect(keys).toEqual(["ArrowUp", "ArrowDown"]);
    expect((await state()).likes).toBe(0);
  });

  it("stops at 25 likes, and starts over the next day", async () => {
    for (let i = 0; i < DAILY_LIKES + 3; i++) {
      await tick();
      vi.setSystemTime(Date.now() + LIKE_GAP_MS);
    }
    expect(keys.filter((k) => k === "ArrowRight")).toHaveLength(DAILY_LIKES);
    expect((await state()).status).toBe("done");
    const tomorrow = Date.now() + 24 * 60 * 60_000;
    expect(likesToday(await state(), tomorrow).likes).toBe(0);
  });

  it("waits when Tinder runs out of likes, and counts no like for it", async () => {
    onKey = (key) => {
      if (key === "ArrowRight") popup("You're out of likes");
    };
    await tick();
    expect(await state()).toMatchObject({ status: "outOfLikes", likes: 0 });
    document.querySelector('[role="dialog"]')?.remove();
    keys = [];
    await tick();
    expect(keys).toEqual([]);
  });

  it("tries a card that does not move only once", async () => {
    document.body.removeEventListener("keydown", listen);
    const dead = (e: KeyboardEvent) => void keys.push(e.key);
    document.body.addEventListener("keydown", dead);
    cards = ["Never moves 26"];
    draw();
    await tick();
    expect((await state()).status).toBe("stuck");
    keys = [];
    await tick();
    expect(keys).toEqual([]);
    document.body.removeEventListener("keydown", dead);
  });
});

describe("the switch is its own", () => {
  it("is in no mode, and does not change which one is on", () => {
    expect(MODES.autopilot.like).toBeUndefined();
    expect(modeOf({ ...MODES.autopilot, like: "auto" })).toBe("autopilot");
    expect(modeOf({ ...MODES.copilot, like: "auto" })).toBe("copilot");
  });

  it("sends and writes no messages", () => {
    const off = { chat: "off", followUp: "off", askOut: "off" } as const;
    const actions = { ...MODES.copilot, like: "auto" } as const;
    expect(sendsReplies({ actions, autoTo: "both" })).toBe(false);
    expect(isAllOff({ swipe: "off", ...off, like: "auto" })).toBe(true);
  });
});
