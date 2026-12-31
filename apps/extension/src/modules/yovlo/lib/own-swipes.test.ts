// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://tinder.com/app/recs"}
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DISCLOSURE_VERSION } from "./disclosure";
import { learnsNow, watchOwnSwipes } from "./own-swipes";
import { DEFAULT_SETTINGS, killSwitchPatch } from "./storage";

/** A made-up stack: who is on top, and whether the profile is open. */
let people: string[] = [];
let isOpen = false;
let photo = 0;
const LIFESTYLE = "Smoking\nSmoker";
const draw = () => {
  const main = document.querySelector("main")!;
  const [name = "", age = ""] = (people[0] ?? "").split(" ");
  const text = !people.length
    ? "Nobody new"
    : isOpen
      ? `${name}${age}\n${LIFESTYLE}\nReport ${name}`
      : `${name}\n${age}\nOpen Profile\nPhoto ${photo}`;
  // jsdom has no layout: innerText is what the page would show.
  Object.defineProperty(main, "innerText", { value: text, configurable: true });
};
/** The top card leaves, a moment after the hand did its part. */
const leaves = (ms = 50) =>
  setTimeout(() => {
    people.shift();
    isOpen = false;
    photo = 0;
    draw();
  }, ms);

const seen: Array<[text: string, isLike: boolean]> = [];
let isLearning = true;
let stop: () => void;

/** The browser marks what a person did; jsdom marks nothing. */
const byHand = new WeakSet<Event>();
const fire = (target: EventTarget, event: Event, isUser = true) => {
  if (isUser) byHand.add(event);
  target.dispatchEvent(event);
};
const key = (name: string, init: KeyboardEventInit = {}, isUser = true) =>
  fire(
    document.body,
    new KeyboardEvent("keydown", { key: name, bubbles: true, ...init }),
    isUser,
  );
const drag = (dx: number, dy = 0) => {
  const card = document.querySelector("main")!;
  const at = (type: string, x: number, y: number) =>
    fire(card, new MouseEvent(type, { bubbles: true, clientX: x, clientY: y }));
  at("pointerdown", 300, 300);
  at("pointerup", 300 + dx, 300 + dy);
};
const press = (label: string) => {
  const button = document.createElement("button");
  button.innerText = label;
  document.body.append(button);
  fire(button, new MouseEvent("click", { bubbles: true }));
  button.remove();
};
const settled = () => vi.advanceTimersByTimeAsync(3000);

describe("when swipes are read", () => {
  const picked = {
    ...DEFAULT_SETTINGS,
    likeWho: "myType" as const,
    disclosureAccepted: DISCLOSURE_VERSION,
  };

  it("only while My type is picked, after the disclosure, not paused", () => {
    expect(learnsNow(picked, { paused: false })).toBe(true);
    expect(learnsNow(picked, { paused: true })).toBe(false);
    for (const settings of [
      DEFAULT_SETTINGS,
      { ...picked, likeWho: undefined },
      { ...picked, likeWho: "everyone" as const },
      { ...picked, disclosureAccepted: 0 },
    ])
      expect(learnsNow(settings, { paused: false })).toBe(false);
  });

  it("never where automatic likes are not offered: the switch is not there", () => {
    const off = killSwitchPatch(picked, { automation: false, photos: true });
    expect(learnsNow({ ...picked, ...off }, { paused: false })).toBe(false);
  });
});

describe("the user's own swipes", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    window.history.pushState({}, "", "/app/recs");
    document.body.innerHTML = "<main></main>";
    people = ["Lina 29", "Mia 30", "Noa 31"];
    isOpen = false;
    photo = 0;
    isLearning = true;
    seen.length = 0;
    draw();
    stop = watchOwnSwipes(document, {
      isOn: () => isLearning,
      isByHand: (e) => byHand.has(e),
      onSwipe: (text, isLike) => void seen.push([text, isLike]),
    });
  });
  afterEach(() => {
    stop();
    vi.useRealTimers();
  });

  it.each([
    ["→", () => key("ArrowRight"), true],
    ["←", () => key("ArrowLeft"), false],
    ["Enter, a Super Like", () => key("Enter"), true],
    ["the Like button", () => press("LIKE"), true],
    ["the Nope button", () => press("Nope"), false],
    ["the Super Like button", () => press("Super Like"), true],
    ["a drag to the right", () => drag(180, 20), true],
    ["a drag to the left", () => drag(-180, -20), false],
  ])("%s counts once the card is gone", async (_, swipe, isLike) => {
    isOpen = true;
    draw();
    swipe();
    expect(seen).toEqual([]);
    leaves();
    await settled();
    expect(seen).toEqual([[`Lina29\n${LIFESTYLE}\nReport Lina`, isLike]]);
  });

  it("uses the profile they had open, for that same person only", async () => {
    isOpen = true;
    draw();
    key("ArrowDown"); // closes it, after reading
    isOpen = false;
    draw();
    key("ArrowRight");
    leaves();
    await settled();
    key("ArrowLeft"); // Mia, never opened
    leaves();
    await settled();
    expect(seen.map(([text]) => text.includes(LIFESTYLE))).toEqual([
      true,
      false,
    ]);
    expect(seen[1]?.[0]).toContain("Mia");
  });

  it("someone else with the same name and age is not the one they had open", async () => {
    people = ["Lina 29", "Mia 30", "Lina 29"];
    isOpen = true;
    draw();
    for (const name of ["ArrowRight", "ArrowRight", "ArrowLeft"]) {
      key(name);
      leaves();
      await settled();
    }
    expect(seen.map(([text]) => text.includes(LIFESTYLE))).toEqual([
      true,
      false,
      false,
    ]);
  });

  it("a pass taken back with Rewind and then liked counts both, alike", async () => {
    isOpen = true;
    draw();
    key("ArrowLeft");
    leaves();
    await settled();
    people.unshift("Lina 29");
    draw();
    key("ArrowRight");
    leaves();
    await settled();
    expect(seen).toEqual([
      [`Lina29\n${LIFESTYLE}\nReport Lina`, false],
      [`Lina29\n${LIFESTYLE}\nReport Lina`, true],
    ]);
  });

  it("never counts what YOVLO pressed", async () => {
    key("ArrowRight", {}, false);
    leaves();
    await settled();
    expect(seen).toEqual([]);
  });

  it("a card that snaps back, or a look at the next photo, is no swipe", async () => {
    drag(180);
    await settled();
    drag(12);
    photo = 1;
    draw();
    await settled();
    press("Next photo");
    photo = 2;
    draw();
    await settled();
    expect(seen).toEqual([]);
  });

  it("two tries on one card that disagree teach nothing", async () => {
    drag(180); // let go too early, or was it already the next card?
    key("ArrowLeft");
    leaves();
    await settled();
    expect(seen).toEqual([]);
  });

  it("the same try twice on one card counts once", async () => {
    key("ArrowLeft");
    key("ArrowLeft");
    leaves();
    await settled();
    expect(seen.map(([, isLike]) => isLike)).toEqual([false]);
  });

  it("quick swipes each count for their own card", async () => {
    key("ArrowRight");
    leaves(20);
    await vi.advanceTimersByTimeAsync(150);
    key("ArrowLeft");
    leaves(20);
    await settled();
    expect(seen.map(([text, isLike]) => [text.split("\n")[0], isLike])).toEqual(
      [
        ["Lina", true],
        ["Mia", false],
      ],
    );
  });

  it("knows the same person under a badge", async () => {
    isOpen = true;
    draw();
    key("ArrowDown");
    Object.defineProperty(document.querySelector("main"), "innerText", {
      value: "Recently active\nLina\n29\nOpen Profile",
      configurable: true,
    });
    key("ArrowRight");
    leaves();
    await settled();
    expect(seen[0]?.[0]).toContain(LIFESTYLE);
  });

  it("no like when Tinder is out of likes", async () => {
    key("ArrowRight");
    const popup = document.createElement("div");
    popup.setAttribute("role", "dialog");
    popup.innerText = "You're out of likes";
    document.body.append(popup);
    leaves();
    await settled();
    expect(seen).toEqual([]);
  });

  it.each([
    ["held down", () => key("ArrowRight", { repeat: true })],
    ["with a modifier", () => key("ArrowLeft", { altKey: true })],
    [
      "in a text box",
      () => {
        const box = document.body.appendChild(document.createElement("input"));
        fire(
          box,
          new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
        );
      },
    ],
  ])("a key %s is no swipe", async (_, swipe) => {
    swipe();
    leaves();
    await settled();
    expect(seen).toEqual([]);
  });

  it("going to another page is no swipe", async () => {
    key("ArrowRight");
    window.history.pushState({}, "", "/app/messages/1");
    people = [];
    draw();
    await settled();
    expect(seen).toEqual([]);
  });

  it("reads nothing while My type is not picked", async () => {
    isLearning = false;
    const read = vi.fn<() => string>(() => "Lina\n29");
    Object.defineProperty(document.querySelector("main"), "innerText", {
      get: read,
      configurable: true,
    });
    key("ArrowRight");
    press("Like");
    drag(180);
    await settled();
    expect(read).not.toHaveBeenCalled();
    expect(seen).toEqual([]);
  });
});
