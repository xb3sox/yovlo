// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://tinder.com/app/recs"}
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { storage as browserStorage } from "wxt/utils/storage";

import { checkDone } from "./checked.fake";
import {
  LIKE_GAP_MS,
  SKIP_AGE,
  SKIP_GOAL,
  SKIP_SCAM,
  dayOf,
  decideCard,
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

vi.mock("./secrets", () => import("./secrets.fake"));
// The background's one queue, without the message in between.
vi.mock("./outbox", async (original) => {
  const outbox = await original<typeof import("./outbox")>();
  return { ...outbox, outboxOp: outbox.runOutboxOp };
});

const why = (text: string) =>
  whySkip(text, { boundaries: ["smoker"], intent: "serious" });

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

  it.each([
    "Ask me about crypto investment",
    "Guaranteed help: invest with me, profit weekly",
    "Send me a gift card first",
    "أرباح يومية مضمونة",
    "أرسل لي فلوس",
    "أعطني فلوس",
    "عطيني تحويل",
    "محتاجة تحويل بسيط",
    "سلفني لآخر الشهر",
  ])("skips a money scam: %j", (text) => {
    expect(decideCard(text, ANYONE)).toBe("skip");
  });

  // Written for chats, where they are a warning. In a bio they are normal.
  it.each([
    "My photos: https://example.com",
    "insta @sara.example",
    "Snapchat: add me",
    "انستا sara.example",
    "سنابي بالبايو",
    "WhatsApp is easier",
    "Why don't you say hi first?",
    "Not in a hurry",
    "أعمل في الاستثمار",
    "الفلوس مو كل شي",
    "ما أحتاج فلوس أحد",
    "ما أبي فلوس",
    "أحب السلفي",
  ])("a normal bio is no reason to skip: %j", (text) => {
    expect(decideCard(text, ANYONE)).toBe("like");
  });

  it.each([
    ["long distance", "Not into long distance", "like"],
    ["long distance", "I'm not looking for long distance", "like"],
    ["long distance", "I don't mind long distance", "skip"],
    ["long distance", "Not against long distance", "skip"],
    ["long distance", "لا مانع عن بعد", "skip"],
    ["married", "If you're married, swipe left", "like"],
    ["married", "No longer married", "like"],
    ["married", "No drama, married", "skip"],
    ["married", "Not single\nMarried", "skip"],
    ["smoker", "Not your average smoker", "skip"],
    ["smoker", "Not just a smoker", "skip"],
    ["smoker", "Please don't be a smoker", "like"],
    ["no kids", "I don't want\nchildren", "skip"],
    ["married", "لا زلت متزوجة", "skip"],
    ["long distance", "لا أبحث عن علاقة عن بعد", "skip"],
    ["smoker", "لا أحب أي مدخن", "like"],
    ["smoker", "Drinking\nNot for me\nSmoking\nSmoker", "skip"],
    // They have none, which says nothing about wanting them.
    ["no kids", "28, no kids", "like"],
    ["no kids", "If you don't want kids, we won't match", "like"],
    // Tinder's own heading is on every profile that answers it.
    ["smoking", "Smoking\n🚬\nNon-smoker", "like"],
    ["smoking", "Smoking\n🚬\nSocial smoker", "skip"],
    ["smoking", "Smoking\nNo", "like"],
    ["smoking", "Smoking\n🚬\nلا", "like"],
    ["drinking", "Drinking\nNot for me", "like"],
    ["drinking", "Drinking\nMost nights", "skip"],
    ["smoking", "I love smoking", "skip"],
  ])("deal-breaker %j on %j: %s", (word, text, choice) => {
    expect(decideCard(text, { ...ANYONE, boundaries: [word] })).toBe(choice);
  });

  // Made-up profile lines in the languages the suggested chips are read in.
  it.each([
    ["smoker", "I'm a smoker, sorry", "skip"],
    ["smoker", "Fumador y amante del café", "skip"],
    ["smoker", "Somos fumadoras y nos encanta bailar", "skip"],
    ["smoker", "رياضي ومدخن", "skip"],
    ["smoker", "أنا المدخن الوحيد في البيت", "skip"],
    ["smoker", "مدخنه وأحب القهوة", "skip"],
    ["smoker", "نحن مدخنين", "skip"],
    ["smoker", "إحنا مدخنين", "skip"],
    ["smoker", "لا شي يهمني، مدخن", "skip"],
    ["married", "Soy casada y busco amistad", "skip"],
    ["married", "Estoy casado", "skip"],
    ["married", "Somos casados", "skip"],
    ["married", "متزوجه", "skip"],
    ["married", "أنا متجوز", "skip"],
    ["married", "أب ومتزوج", "skip"],
    ["married", "نحن متزوجين", "skip"],
    ["long distance", "Abierta a una relación a distancia", "skip"],
    ["no kids", "No quiero niños", "skip"],
    ["no kids", "لا أريد أولاد", "skip"],
    ["no kids", "ما ابغى عيال", "skip"],
    ["no kids", "مش عايزة أطفال", "skip"],
    ["no kids", "ولا أريد الإنجاب", "skip"],
    ["smoker", "I never been a smoker", "like"],
    ["smoker", "No soy fumadora", "like"],
    ["smoker", "Ni fumador ni bebedor", "like"],
    ["smoker", "Vivo sin ser fumador", "like"],
    ["smoker", "Nunca he sido fumadora", "like"],
    ["smoker", "Ex fumador", "like"],
    ["smoker", "Si eres fumador, desliza a la izquierda", "like"],
    ["smoker", "No me gusta el fumador", "like"],
    ["smoker", "No quiero un fumador", "like"],
    ["smoker", "Odio al fumador", "like"],
    ["smoker", "Abstenerse fumadores", "like"],
    ["smoker", "Fumadores abstenerse", "like"],
    ["smoker", "Fumador no, gracias", "like"],
    ["smoker", "No somos fumadores", "like"],
    ["smoker", "Mis amigos son fumadores", "like"],
    ["smoker", "رياضية وغير مدخنة", "like"],
    ["smoker", "لست متزوج ولا مدخن", "like"],
    ["smoker", "ماني مدخن", "like"],
    ["smoker", "أنا مو من المدخنين", "like"],
    ["smoker", "لست من المدخنين", "like"],
    ["smoker", "ما أنا مدخن", "like"],
    ["smoker", "ما أحب المدخن", "like"],
    ["smoker", "أكره المدخنين", "like"],
    ["smoker", "ممنوع المدخنين", "like"],
    ["smoker", "أصحابي مدخنين", "like"],
    ["smoker", "إذا كنت مدخن لا تعجبني", "like"],
    ["smoker", "لو أنت مدخن مرر يسار", "like"],
    ["smoker", "مدخن؟ لا شكرا", "like"],
    ["smoker", "نحن لسنا مدخنين", "like"],
    ["married", "No estoy casada", "like"],
    ["married", "Nunca he estado casado", "like"],
    ["married", "Never been married", "like"],
    ["married", "Si estás casado, ni lo intentes", "like"],
    ["married", "Nada de casados", "like"],
    ["married", "Mis padres están casados hace 30 años", "like"],
    ["married", "Casado con mi trabajo", "like"],
    ["married", "ولست متزوجة", "like"],
    ["married", "عمري ما كنت متزوج", "like"],
    ["married", "كل صديقاتي متزوجين", "like"],
    ["married", "المتزوجين لا يراسلوني", "like"],
    ["long distance", "Trabajo a distancia desde casa", "like"],
    ["long distance", "Estudio a distancia", "like"],
    ["long distance", "أعمل عن بعد", "like"],
    ["long distance", "دوامي عن بعد", "like"],
    ["long distance", "Nada de relaciones a distancia", "like"],
    ["long distance", "ما أبي علاقة، ولا عن بعد", "like"],
    ["no kids", "No quiero hijos todavía", "like"],
    ["no kids", "لا أريد أطفال الآن", "like"],
    ["no kids", "Quiero niños", "like"],
    ["married", "Casada con el amor de mi vida", "skip"],
    ["married", "Casado con mi mejor amiga", "skip"],
    ["married", "Casada con mi carrera", "like"],
    ["married", "لست مهتمة في متزوج", "like"],
    ["no kids", "ما ابغي اطفال", "skip"],
    ["married", "والمتزوجة تعرف قصدي", "skip"],
    ["long distance", "Educación a distancia", "like"],
    ["long distance", "Corredora de larga distancia", "like"],
    ["long distance", "Busco amor a distancia", "skip"],
  ])("suggested deal-breaker %j on %j: %s", (chip, text, choice) => {
    expect(decideCard(text, { ...ANYONE, boundaries: [chip] })).toBe(choice);
  });

  it.each([
    ["مدخن", "المدخن", "like"],
    ["قهوة", "قهوه", "like"],
    ["fumador", "No soy fumador", "skip"],
  ])("a typed word %j is matched as before on %j: %s", (word, text, choice) => {
    expect(decideCard(text, { ...ANYONE, boundaries: [word] })).toBe(choice);
  });

  it("says which of the user's rules skipped them", () => {
    expect(why("Social smoker")).toBe("smoker");
    expect(why("Looking for\nNew friends")).toBe(SKIP_GOAL);
    expect(why("Trade bitcoin with me")).toBe(SKIP_SCAM);
    expect(why("Sara 18\nI'm actually 16, loves dogs")).toBe(SKIP_AGE);
    expect(why("Sara 18\nI’m 17\nLooking for\nNew friends")).toBe(SKIP_AGE);
    expect(why("Sara 18\ntengo 17\nBusco")).toBe(SKIP_AGE);
    expect(why("Sara 18\nI'm 17\nminutes")).toBe(SKIP_AGE);
    expect(why("Sara 25\nI'm 17 km away")).toBeNull();
    expect(why("Coffee and hikes")).toBeNull();
  });

  it.each([
    ["serious", "Short-term fun", "skip"],
    ["serious", "Long-term, open to short", "like"],
    ["casual", "Long-term partner", "skip"],
    ["casual", "New friends", "skip"],
    ["open", "New friends", "like"],
    ["open", "Long-term partner", "like"],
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
/** What only the full profile says, and how long Tinder takes to show it. */
let fullProfile = "";
let opensAfter = 0;

const draw = () => {
  const [top = ""] = cards;
  document.querySelector("main")!.innerHTML = top
    ? `<img alt=""><pre>${top}${isOpen ? `\n${fullProfile}\nReport Sara` : ""}\nOpen Profile</pre>`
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
    expect(await state()).toMatchObject({
      likes: 0,
      skips: 1,
      why: { smoker: 1 },
    });
  });

  it("starts the reasons over the next day", async () => {
    await run(storage.setSettings({ boundaries: ["smoker"] }));
    await run(
      storage.setLikeState({ day: "yesterday", skips: 9, why: { married: 9 } }),
    );
    cards[0] = "Sara 26\nSmoker";
    draw();
    await tick();
    expect((await state()).why).toEqual({ smoker: 1 });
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

  it("waits for a slow profile, and skips the deal-breaker in it", async () => {
    await run(storage.setSettings({ boundaries: ["smoker"] }));
    fullProfile = "Smoking\nSmoker";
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
      vi.setSystemTime(Date.now() + LIKE_GAP_MS);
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

  it("looks at more people when more likes are wanted", async () => {
    await run(storage.setLikeState({ day: dayOf(), likes: 0, skips: 75 }));
    await tick();
    expect((await state()).status).toBe("done");
    await run(storage.setSettings({ likesPerDay: 60, manyLikes: true }));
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
    await run(storage.setSettings({ likesPerDay: 60, manyLikes: true }));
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
