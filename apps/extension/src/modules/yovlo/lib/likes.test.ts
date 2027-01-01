// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://tinder.com/app/recs"}
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { storage as browserStorage } from "wxt/utils/storage";

import { checkDone } from "./checked.fake";
import {
  SKIP_AGE,
  dayOf,
  likeGap,
  likeTick,
  likesToday,
  whySkip,
} from "./likes";
import { resetFakeSecrets } from "./secrets.fake";
import {
  DEFAULT_SETTINGS,
  KEYS,
  MODES,
  isAllOff,
  modeOf,
  sendsReplies,
  storage,
} from "./storage";
import { EMPTY_TASTE } from "./taste";

import type { Taste } from "./taste";

vi.mock("./secrets", () => import("./secrets.fake"));
// The background's one queue, without the message in between.
vi.mock("./outbox", async (original) => {
  const outbox = await original<typeof import("./outbox")>();
  return { ...outbox, outboxOp: outbox.runOutboxOp };
});

/** Thirty-odd swipes by hand: they always pass on smokers. */
const NEVER_SMOKERS: Taste = {
  counts: {
    Coffee: { like: 30, pass: 12 },
    "Smoking: Smoker": { like: 0, pass: 12 },
  },
  swipes: 42,
  likes: 30,
};
const SMOKER =
  "Lina29\nEssentials\n3 kilometers away\nSmoking\nSmoker\nInterests\nCoffee\nReport Lina";

describe("who gets a like", () => {
  // Deal-breakers, another goal and scam words once passed on people here.
  it.each([
    "Sara 26",
    "Sara 26\nSmoking\nSmoker\nHappily married",
    "Sara 26\nLooking for\nNew friends",
    "Sara 26\nAsk me about crypto, snap: sara_x",
    "سارة 26\nمدخنة، ما أبي عيال",
  ])("everyone: %j", (text) => {
    expect(whySkip(text, "everyone", NEVER_SMOKERS)).toBeNull();
  });

  it.each(["everyone", "myType"] as const)(
    "%s: never someone who says they are under 18",
    (who) => {
      expect(whySkip("Sara 18\nI'm 16 btw", who, EMPTY_TASTE)).toBe(SKIP_AGE);
    },
  );

  it("my type: passes on what the user almost always passes on, and says what", () => {
    expect(whySkip(SMOKER, "myType", NEVER_SMOKERS)).toBe("Smoking: Smoker");
    expect(
      whySkip("Mia30\nEssentials\nInterests\nCoffee", "myType", NEVER_SMOKERS),
    ).toBeNull();
    expect(whySkip("Mia 30", "myType", NEVER_SMOKERS)).toBeNull();
  });

  it("my type: likes everyone until it has learned", () => {
    expect(whySkip(SMOKER, "myType", EMPTY_TASTE)).toBeNull();
    expect(
      whySkip(SMOKER, "myType", { ...NEVER_SMOKERS, swipes: 19 }),
    ).toBeNull();
  });
});

// jsdom lays nothing out: no innerText, and every page counts as hidden.
Object.defineProperty(HTMLElement.prototype, "innerText", {
  configurable: true,
  get(this: HTMLElement) {
    return this.textContent;
  },
});
let isHidden = false;
Object.defineProperty(document, "hidden", { get: () => isHidden });

/** A small Tinder stack that listens to the keys the real one does. */
let cards: string[] = [];
let isOpen = false;
let keys: string[] = [];
let onKey: ((key: string) => void) | null = null;
/** What only the full profile says, and how long Tinder takes to show it. */
let fullProfile = "";
let opensAfter = 0;

const draw = () => {
  const [top = ""] = cards;
  document.querySelector("main")!.innerHTML = top
    ? `<img alt=""><pre>${top}${isOpen ? `\nEssentials\n3 kilometers away\n${fullProfile}\nReport Sara` : ""}\nOpen Profile</pre>`
    : "<p>No one new around you</p>";
};

const listen = (e: KeyboardEvent) => {
  keys.push(e.key);
  onKey?.(e.key);
  if (e.key === "ArrowUp")
    setTimeout(() => {
      isOpen = true;
      draw();
    }, opensAfter);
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
    isHidden = false;
    keys = [];
    onKey = null;
    fullProfile = "";
    opensAfter = 0;
    draw();
    document.body.addEventListener("keydown", listen);
    await run(storage.setKillSwitches({ automation: true, photos: true }));
    await fakeBrowser.storage.local.set({
      autoRegion: { allowed: true, at: Date.now() },
    });
    await browserStorage.setItem(`local:${KEYS.settings}`, {
      actions: { ...MODES.copilot, like: "auto" },
      likeWho: "everyone",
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

  /** Likes in the next minute, looking once a second like the page does. */
  const inAMinute = async (key = "ArrowRight") => {
    keys = [];
    const end = Date.now() + 60_000;
    while (Date.now() < end) {
      await tick();
      vi.setSystemTime(Date.now() + 1000);
    }
    return keys.filter((k) => k === key).length;
  };

  it.each([
    [1, 1],
    [5, 5],
  ] as const)("at %i a minute, likes no more than that", async (pace, most) => {
    await run(storage.setSettings({ likesPerMinute: pace }));
    const likes = await inAMinute();
    expect(likes).toBeLessThanOrEqual(most);
    expect(likes).toBeGreaterThanOrEqual(most - 1);
  });

  it("a card that leaves late still counts, and the pace holds", async () => {
    await run(storage.setSettings({ likesPerMinute: 1 }));
    document.body.removeEventListener("keydown", listen);
    // Longer than YOVLO waits for the next card.
    const late = (e: KeyboardEvent) => {
      if (e.key !== "ArrowRight") return listen(e);
      keys.push(e.key);
      setTimeout(() => {
        cards.shift();
        draw();
      }, 3500);
    };
    document.body.addEventListener("keydown", late);
    const likes = await inAMinute();
    document.body.removeEventListener("keydown", late);
    expect(likes).toBe(1);
    expect(await state()).toMatchObject({ status: "running", likes: 1 });
  });

  it("a like that runs over midnight starts the new day at one", async () => {
    vi.setSystemTime(new Date(2026, 11, 27, 23, 59, 59));
    await fakeBrowser.storage.local.set({
      autoRegion: { allowed: true, at: Date.now() },
    });
    await run(storage.setLikeState({ day: dayOf(), likes: 24 }));
    await tick();
    expect(keys).toContain("ArrowRight");
    expect(likesToday(await state()).likes).toBe(1);
  });

  it("my type: a pass takes its turn too", async () => {
    await run(storage.setSettings({ likeWho: "myType" }));
    await browserStorage.setItem(`local:${KEYS.taste}`, NEVER_SMOKERS);
    fullProfile = "Smoking\nSmoker";
    expect(await inAMinute("ArrowLeft")).toBeLessThanOrEqual(5);
  });

  it("goes at the fastest pace only with the user's yes to it", async () => {
    await run(storage.setSettings({ likesPerMinute: 15 }));
    expect(await inAMinute()).toBeLessThanOrEqual(5);
    await run(storage.setSettings({ manyLikes: true }));
    const likes = await inAMinute();
    expect(likes).toBeGreaterThan(9);
    expect(likes).toBeLessThanOrEqual(15);
  });

  it.each([[undefined], [0], [4], [60], ["15"], [null]])(
    "goes back to 5 a minute when %j is stored",
    async (likesPerMinute) => {
      await run(
        storage.setSettings({ likesPerMinute: likesPerMinute as never }),
      );
      expect((await storage.getSettings()).likesPerMinute).toBe(5);
    },
  );

  it("likes everyone: deal-breakers, another goal, anything but under 18", async () => {
    await run(
      storage.setSettings({ boundaries: ["smoker"], intent: "serious" }),
    );
    fullProfile = "Smoking\nSmoker\nLooking for\nNew friends";
    await tick();
    expect(keys.at(-1)).toBe("ArrowRight");
    expect(await state()).toMatchObject({ likes: 1, skips: 0 });
    vi.setSystemTime(Date.now() + 60_000);
    fullProfile = "I am 16";
    draw();
    await tick();
    expect(keys.at(-1)).toBe("ArrowLeft");
    expect(await state()).toMatchObject({
      likes: 1,
      skips: 1,
      why: { [SKIP_AGE]: 1 },
    });
  });

  it("my type: passes on a clear no, counts no like and says why", async () => {
    await run(storage.setSettings({ likeWho: "myType" }));
    await browserStorage.setItem(`local:${KEYS.taste}`, NEVER_SMOKERS);
    fullProfile = "Smoking\nSmoker";
    await tick();
    expect(keys.at(-1)).toBe("ArrowLeft");
    expect(await state()).toMatchObject({
      likes: 0,
      skips: 1,
      why: { "Smoking: Smoker": 1 },
    });
    // What it did itself never teaches it anything.
    expect(await storage.getTaste()).toEqual(NEVER_SMOKERS);
  });

  it("my type: what is forgotten while a profile is open stays forgotten", async () => {
    const why = { Clubbing: 1 };
    await run(storage.setLikeState({ day: dayOf(), skips: 1, why }));
    fullProfile = "I am 16";
    opensAfter = 1000;
    const step = likeTick(document, () => false);
    await vi.advanceTimersByTimeAsync(500);
    await run(storage.setLikeState({ why: {} }));
    await run(step);
    expect(await state()).toMatchObject({ skips: 2 });
    expect((await state()).why).toEqual({ [SKIP_AGE]: 1 });
  });

  it("starts the reasons over the next day", async () => {
    await run(
      storage.setLikeState({
        day: "yesterday",
        skips: 9,
        why: { Clubbing: 9 },
      }),
    );
    fullProfile = "I am 16";
    await tick();
    expect((await state()).why).toEqual({ [SKIP_AGE]: 1 });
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
      () =>
        storage.setLikeState({
          day: dayOf(),
          likes: DEFAULT_SETTINGS.likesPerDay,
        }),
    ],
  ])("presses nothing when %s", async (_, setup) => {
    await run(setup());
    await tick();
    expect(keys).toEqual([]);
  });

  // Theirs, not ours: the panel says it waits for them, not for Tinder.
  it.each([
    ["is on the page", () => undefined, true],
    ["has a match to close", () => popup("It's a match!"), false],
    [
      "opened a profile",
      () => {
        isOpen = true;
        draw();
      },
      false,
    ],
  ])("keeps its hands off while the user %s", async (_, setup, isBusy) => {
    setup();
    await tick(() => isBusy);
    expect(keys).toEqual([]);
    expect((await state()).status).toBe("yours");
  });

  it("a hidden second Tinder tab says nothing while another is at work", async () => {
    await run(
      storage.setLikeState({ status: "running", swipedAt: Date.now() }),
    );
    isHidden = true;
    await tick();
    expect((await state()).status).toBe("running");
    // Nobody at work any more: now it is true.
    vi.setSystemTime(Date.now() + likeGap(DEFAULT_SETTINGS) + 10_000);
    await tick();
    expect((await state()).status).toBe("waiting");
  });

  it("a Pause while the profile is open stops the like", async () => {
    onKey = (key) => {
      if (key === "ArrowUp") void storage.setAutomation({ paused: true });
    };
    await tick();
    // Hands off at once, even from the profile it opened.
    expect(keys).toEqual(["ArrowUp"]);
    expect((await state()).likes).toBe(0);
    // Resumed: it closes its own profile and goes on.
    onKey = null;
    await run(storage.setAutomation({ paused: false }));
    // Off until the kill switches are asked again, which takes a moment.
    await tick();
    await run(checkDone());
    await tick();
    expect(keys[1]).toBe("ArrowDown");
    await tick();
    expect((await state()).likes).toBe(1);
  });

  it("switched off just before the press, likes nobody", async () => {
    let isClosing = false;
    onKey = (key) => {
      isClosing ||= key === "ArrowDown";
    };
    const getSettings = storage.getSettings;
    const spy = vi
      .spyOn(storage, "getSettings")
      .mockImplementation(async () => {
        const settings = await getSettings();
        // Off right after each read: only the last one may allow the press.
        if (isClosing) {
          isClosing = false;
          await storage.setSettings({ actions: MODES.copilot });
        }
        return settings;
      });
    await tick();
    spy.mockRestore();
    expect(keys).toEqual(["ArrowUp", "ArrowDown"]);
    expect((await state()).likes).toBe(0);
  });

  it("leaves the profile it opened alone once the user has touched it", async () => {
    onKey = (key) => {
      if (key === "ArrowUp") void storage.setAutomation({ paused: true });
    };
    await tick();
    onKey = null;
    await run(storage.setAutomation({ paused: false }));
    await run(checkDone());
    await tick(() => true);
    await tick();
    expect(keys).toEqual(["ArrowUp"]);
  });

  it("waits for a slow profile, and reads it", async () => {
    fullProfile = "I am 16";
    opensAfter = 3000;
    await tick();
    expect(keys.at(-1)).toBe("ArrowLeft");
    expect(await state()).toMatchObject({ likes: 0, skips: 1 });
  });

  it("likes nobody whose full profile never opened", async () => {
    // Her own name: a card that got stuck is remembered.
    cards[0] = "Mia 30";
    draw();
    opensAfter = 60_000;
    await tick();
    expect(keys).not.toContain("ArrowRight");
    expect(await state()).toMatchObject({ status: "stuck", likes: 0 });
  });

  it("two Tinder windows send one like between them", async () => {
    await run(
      storage.setLikeState({
        day: dayOf(),
        likes: DEFAULT_SETTINGS.likesPerDay - 1,
      }),
    );
    await run(
      Promise.all([
        likeTick(document, () => false),
        likeTick(document, () => false),
      ]),
    );
    expect(keys.filter((k) => k === "ArrowRight")).toHaveLength(1);
    expect((await state()).likes).toBe(DEFAULT_SETTINGS.likesPerDay);
  });

  it("stops at 25 likes, and starts over the next day", async () => {
    for (let i = 0; i < DEFAULT_SETTINGS.likesPerDay + 3; i++) {
      await tick();
      vi.setSystemTime(Date.now() + likeGap(DEFAULT_SETTINGS));
    }
    expect(keys.filter((k) => k === "ArrowRight")).toHaveLength(
      DEFAULT_SETTINGS.likesPerDay,
    );
    expect((await state()).status).toBe("done");
    const tomorrow = Date.now() + 24 * 60 * 60_000;
    expect(likesToday(await state(), tomorrow).likes).toBe(0);
  });

  it("stops at the number the user picked, and goes on after a higher one", async () => {
    await run(storage.setSettings({ likesPerDay: 10 }));
    await run(storage.setLikeState({ day: dayOf(), likes: 10 }));
    await tick();
    expect(keys).toEqual([]);
    expect((await state()).status).toBe("done");
    await run(storage.setSettings({ likesPerDay: 15 }));
    await tick();
    expect((await state()).likes).toBe(11);
  });

  it.each(["ArrowLeft", "ArrowRight"])(
    "respects a slower pace picked while the profile is open before %s",
    async (key) => {
      await run(storage.setSettings({ likesPerMinute: 5 }));
      await tick();
      const last = (await state()).swipedAt ?? 0;
      if (key === "ArrowLeft") fullProfile = "I am 16";
      vi.setSystemTime(last + 12_000);
      keys = [];
      onKey = (key) => {
        if (key === "ArrowUp") void storage.setSettings({ likesPerMinute: 1 });
      };
      await tick();
      expect(keys).toEqual(["ArrowUp", "ArrowDown"]);
      expect(await state()).toMatchObject({ likes: 1, swipedAt: last });

      vi.setSystemTime(last + 60_000);
      await tick();
      expect(keys.at(-1)).toBe(key);
    },
  );

  it("a lower number picked while the profile is open stops the like", async () => {
    await run(storage.setLikeState({ day: dayOf(), likes: 10 }));
    onKey = (key) => {
      if (key === "ArrowUp") void storage.setSettings({ likesPerDay: 10 });
    };
    await tick();
    expect(keys).not.toContain("ArrowRight");
    expect(await state()).toMatchObject({ status: "done", likes: 10 });
  });

  it.each([1, 7, 60, 1440])("takes %i likes a day", async (likesPerDay) => {
    await run(storage.setSettings({ likesPerDay }));
    expect((await storage.getSettings()).likesPerDay).toBe(likesPerDay);
  });

  it.each([0, -3, 2.5, 1441, Number.NaN, "60", null])(
    "goes back to 25 when %s is stored",
    async (likesPerDay) => {
      await run(storage.setSettings({ likesPerDay: likesPerDay as never }));
      expect((await storage.getSettings()).likesPerDay).toBe(25);
    },
  );

  it("my type: a day of passing ends at some point, and later with more likes", async () => {
    await run(storage.setSettings({ likeWho: "myType" }));
    await run(storage.setLikeState({ day: dayOf(), likes: 0, skips: 75 }));
    await tick();
    expect((await state()).status).toBe("done");
    await run(storage.setSettings({ likesPerDay: 60, manyLikes: true }));
    await tick();
    expect((await state()).likes).toBe(1);
  });

  it("everyone: skips never end the day", async () => {
    await run(storage.setLikeState({ day: dayOf(), likes: 0, skips: 500 }));
    await tick();
    expect((await state()).likes).toBe(1);
  });

  it("stops at 25 whatever is stored, until the user said yes to more", async () => {
    await run(storage.setSettings({ likesPerDay: 60 }));
    await run(storage.setLikeState({ day: dayOf(), likes: 25 }));
    await tick();
    expect(keys).toEqual([]);
    expect((await state()).status).toBe("done");
    await run(storage.setSettings({ manyLikes: true }));
    await tick();
    expect((await state()).likes).toBe(26);
  });

  it("a lower number also lowers how many people it looks at, at once", async () => {
    await run(
      storage.setSettings({
        likesPerDay: 60,
        manyLikes: true,
        likeWho: "myType",
      }),
    );
    await run(storage.setLikeState({ day: dayOf(), likes: 0, skips: 80 }));
    onKey = (key) => {
      if (key === "ArrowUp") void storage.setSettings({ likesPerDay: 20 });
    };
    await tick();
    expect(keys).not.toContain("ArrowRight");
    expect((await state()).status).toBe("done");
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
    // Its profile opens and closes, but no like goes through.
    const dead = (e: KeyboardEvent) => {
      keys.push(e.key);
      isOpen = e.key === "ArrowUp";
      draw();
    };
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
