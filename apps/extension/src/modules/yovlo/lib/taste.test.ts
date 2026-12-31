import { beforeEach, describe, expect, it } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { storage as browserStorage } from "wxt/utils/storage";

import { KEYS, contentPatch, storage } from "./storage";
import {
  EMPTY_TASTE,
  TASTE_READY,
  cardTraits,
  learnSwipe,
  notMyType,
  passesOn,
} from "./taste";

import type { Taste, Trait } from "./taste";

/** An open Tinder profile's text (shape from live recon, 2026-11; made-up person). */
const profile = (...interests: string[]) =>
  [
    "Lina29",
    "Looking for",
    "💘",
    "Long-term partner",
    "About me",
    "Two dogs and a van",
    "Pets",
    "are my whole life",
    "Essentials",
    "3 kilometers away",
    "Lifestyle",
    "Smoking",
    "Non-smoker",
    "Dietary Preference",
    "Halal",
    "Workout",
    "Never",
    "Interests",
    ...interests,
    "Block Lina",
    "Report Lina",
    "NOPE",
  ].join("\n");

/** A taste after swiping by hand: how many of each, and which way. */
const taught = (
  ...swipes: Array<[times: number, traits: Trait[], isLike: boolean]>
): Taste =>
  swipes.reduce<Taste>((taste, [times, traits, isLike]) => {
    for (let i = 0; i < times; i++) taste = learnSwipe(taste, traits, isLike);
    return taste;
  }, EMPTY_TASTE);

describe("what a profile says", () => {
  it("is Tinder's own words: goal, lifestyle and interests", () => {
    expect(cardTraits(profile("Hiking", "Coffee"))).toEqual([
      "Looking for: Long-term partner",
      "Smoking: Non-smoker",
      "Workout: Never",
      "Hiking",
      "Coffee",
    ]);
  });

  it("is never a name or a number, nor what comes after the interests", () => {
    expect(
      cardTraits(profile("Hiking", "Lina's songs", "tacos and naps")).at(-1),
    ).toBe("Hiking");
    expect(
      cardTraits(profile("Hiking", "The way to my heart is", "tacos")).at(-1),
    ).toBe("Hiking");
    expect(cardTraits(profile("Hiking", "Call 555 0100")).at(-1)).toBe(
      "Hiking",
    );
  });

  it("is never what they wrote, however much it looks like Tinder's own", () => {
    const bio = [
      "About me",
      "Interests",
      "My dog Bella",
      "Looking for",
      "Someone who cooks",
      "Essentials",
      "Good coffee",
    ];
    const card = profile("Hiking").split("\n");
    const at = card.indexOf("About me");
    const text = [...card.slice(0, at), ...bio, ...card.slice(at + 1)];
    expect(cardTraits(text.join("\n"))).toEqual(cardTraits(profile("Hiking")));
    // No Essentials of Tinder's: where the bio ends isn't clear.
    expect(cardTraits(["Lina29", ...bio.slice(0, 5)].join("\n"))).toEqual([]);
    expect(
      cardTraits(
        ["Lina29", "Essentials", "3 km", ...bio.slice(0, 5)].join("\n"),
      ),
    ).toEqual([]);
  });

  it("stops at a question they answered", () => {
    expect(
      cardTraits(profile("Hiking", "I geek out on…", "old maps")).at(-1),
    ).toBe("Hiking");
  });

  // Faith, politics, origin, orientation and health: left out, whatever they swipe.
  it.each([
    "Spirituality",
    "Church",
    "Gospel",
    "Góspel",
    "Ramadan",
    "Black Lives Matter",
    "Stop Asian Hate",
    "LGBTQIA+ Rights",
    "Pride",
    "Feminism",
    "Voter Rights",
    "Politics",
    "Activism",
    "Mental Health Awareness",
    "Disability Rights",
    "الدين",
    "حقوق المرأة",
    "Derechos LGBTQ+",
    "Iglesia",
  ])("leaves out %s", (interest) => {
    expect(cardTraits(profile("Hiking", interest))).toContain("Hiking");
    expect(cardTraits(profile("Hiking", interest))).not.toContain(interest);
  });

  it("is nothing on a closed card, or on a page that is no profile", () => {
    expect(cardTraits("Lina\n29\nOpen Profile\n3 kilometers away")).toEqual([]);
    expect(cardTraits("")).toEqual([]);
    expect(cardTraits("constructor\ntoString\nInterests")).toEqual([]);
  });

  it("reads the goal and the interests on Tinder in Arabic", () => {
    expect(
      cardTraits(
        "لينا29\nأبحث عن\n💘\nعلاقة جادة\nالأساسيات\nعلى بعد ٣ كم\nالاهتمامات\nقهوة\nالإبلاغ عن لينا",
      ),
    ).toEqual(["أبحث عن: علاقة جادة", "قهوة"]);
  });
});

describe("what the user almost always passes on", () => {
  const OTHERS: Trait[] = ["Coffee"];
  const SMOKER: Trait[] = ["Smoking: Smoker", "Coffee"];

  it("is learned from their own swipes", () => {
    const taste = taught(
      [40, OTHERS, true],
      [15, OTHERS, false],
      [9, SMOKER, false],
    );
    expect(passesOn(taste)).toEqual(["Smoking: Smoker"]);
    expect(notMyType(SMOKER, taste)).toBe("Smoking: Smoker");
    expect(notMyType(OTHERS, taste)).toBeNull();
    expect(notMyType([], taste)).toBeNull();
  });

  it("passes on nobody before enough swipes", () => {
    const taste = taught([TASTE_READY - 9, OTHERS, true], [8, SMOKER, false]);
    expect(taste.swipes).toBe(TASTE_READY - 1);
    expect(passesOn(taste)).toEqual([]);
    expect(passesOn(learnSwipe(taste, SMOKER, false))).toEqual([
      "Smoking: Smoker",
    ]);
  });

  it("unsure is a like: half and half, or seen only a few times", () => {
    expect(
      passesOn(
        taught([20, OTHERS, true], [10, SMOKER, true], [10, SMOKER, false]),
      ),
    ).toEqual([]);
    expect(passesOn(taught([60, OTHERS, true], [3, SMOKER, false]))).toEqual(
      [],
    );
  });

  it("someone who passes on most people is not guessed about", () => {
    // Nine in ten passes: eight smokers passed on say nothing special.
    expect(
      passesOn(
        taught([10, OTHERS, true], [90, OTHERS, false], [8, SMOKER, false]),
      ),
    ).toEqual([]);
  });

  it("one odd one among hundreds is luck, not their type", () => {
    // Six passes in a row on one interest, by someone who likes six in ten.
    const odd: [number, Trait[], boolean] = [6, ["Karaoke"], false];
    expect(
      passesOn(taught([24, OTHERS, true], [10, OTHERS, false], odd)),
    ).toEqual(["Karaoke"]);
    const many = Array.from(
      { length: 150 },
      (_, i): [number, Trait[], boolean][] => [
        [3, [`Interest ${i}`], true],
        [2, [`Interest ${i}`], false],
      ],
    ).flat();
    expect(passesOn(taught(...many, odd))).toEqual([]);
  });

  it("a swipe with nothing to read teaches nothing", () => {
    expect(learnSwipe(EMPTY_TASTE, [], true)).toBe(EMPTY_TASTE);
  });
});

describe("where it is kept", () => {
  beforeEach(() => fakeBrowser.reset());

  it("counts one swipe at a time, also when two come at once", async () => {
    await Promise.all([
      storage.learnSwipe(["Coffee"], true),
      storage.learnSwipe(["Coffee", "Clubbing"], false),
      storage.learnSwipe([], true),
    ]);
    expect(await storage.getTaste()).toEqual({
      counts: { Coffee: { like: 1, pass: 1 }, Clubbing: { like: 0, pass: 1 } },
      swipes: 2,
      likes: 1,
    });
  });

  it("starts over from what the old auto-swipe learned", async () => {
    await browserStorage.setItem(`local:${KEYS.taste}`, {
      counts: { tall: { like: 9, pass: 1 } },
      swipes: 10,
      likes: 9,
      hidden: ["tall"],
    });
    expect(await storage.getTaste()).toEqual(EMPTY_TASTE);
    await storage.learnSwipe(["Coffee"], true);
    expect((await storage.getTaste()).counts).toEqual({
      Coffee: { like: 1, pass: 0 },
    });
  });

  it("an update erases what the old auto-swipe learned, and only that", async () => {
    const key = `local:${KEYS.taste}` as const;
    const own = { ...EMPTY_TASTE, counts: { Tea: { like: 1, pass: 0 } } };
    await browserStorage.setItem(key, { ...own, hidden: ["tall"] });
    await storage.dropOldTaste();
    expect(await browserStorage.getItem(key)).toEqual(EMPTY_TASTE);
    await browserStorage.setItem(key, own);
    await storage.dropOldTaste();
    expect(await browserStorage.getItem(key)).toEqual(own);
  });

  it("the Tinder tab can't pick it, nor the pace", () => {
    expect(
      contentPatch({
        likeWho: "myType",
        likesPerMinute: 15,
        manyLikes: true,
        locale: "ar",
      }),
    ).toEqual({ locale: "ar" });
  });

  // No AI, no sync, no usage stats: only what likes people and what shows it.
  it("is read by the likes and the panel, and nothing else", () => {
    const sources = import.meta.glob<string>(
      ["../../../**/*.{ts,tsx}", "!../../../**/*.test.{ts,tsx}"],
      { query: "?raw", import: "default", eager: true },
    );
    const readers = Object.entries(sources)
      .filter(([, code]) => /getTaste|useTaste\(|KEYS\.taste/.test(code))
      .map(([path]) => path.split("/").at(-1));
    expect(new Set(readers)).toEqual(
      new Set([
        "autopilot.tsx",
        "hooks.ts",
        "likes.ts",
        "storage.ts",
        "your-data.tsx",
      ]),
    );
  });
});
