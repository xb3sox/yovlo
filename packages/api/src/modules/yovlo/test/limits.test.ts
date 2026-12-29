import { describe, expect, it, vi } from "vitest";

import { CLOUD_DRAFTS_A_MONTH } from "@workspace/billing";

vi.mock("@workspace/db/server", () => ({ db: {} }));

const { fitsFreeDrafts, limitEnds } = await import("../queries");
const { DRAFT_TIMEOUT_MS, FREE_DRAFTS, LIMITS } = await import("../limits");

const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const at = (ms: number) => new Date(ms);

const fitsLimits = (...input: Parameters<typeof limitEnds>) =>
  limitEnds(...input) === null;

describe("fitsLimits (rolling windows)", () => {
  it("allows up to the burst cap in 10 minutes, then refuses", () => {
    const now = 100 * MIN;
    const past = Array.from({ length: 59 }, (_, i) => at(now - i * 1000));
    expect(fitsLimits(past, LIMITS, at(now))).toBe(true);
    expect(fitsLimits([...past, at(now - 60_000)], LIMITS, at(now))).toBe(
      false,
    );
  });

  it("does not reset at a clock boundary: 60 drafts at 9:59 still count at 10:01", () => {
    const boundary = 600 * MIN; // a whole 10-minute mark
    const justBefore = Array.from({ length: 60 }, () => at(boundary - 1000));
    expect(fitsLimits(justBefore, LIMITS, at(boundary + 1000))).toBe(false);
    // Once 10 minutes have passed since those drafts, room again.
    expect(fitsLimits(justBefore, LIMITS, at(boundary + 10 * MIN))).toBe(true);
  });

  it("enforces the daily cap with no burst in sight", () => {
    const now = 3000 * MIN;
    const spread = Array.from({ length: 600 }, (_, i) =>
      at(now - 20 * MIN - i * MIN),
    );
    expect(fitsLimits(spread, LIMITS, at(now))).toBe(false);
  });

  it("enforces a monthly cap below 30 days of the daily cap", () => {
    const monthly = LIMITS.find((limit) => limit.window === 30 * DAY);
    // Shown on the pricing page and in the panel.
    expect(monthly?.max).toBe(CLOUD_DRAFTS_A_MONTH);
    const max = monthly?.max ?? 0;
    expect(max).toBeLessThan(30 * 600);
    const now = 100_000 * MIN;
    // Spread over 28 days, a day back: well under the daily cap any day.
    const spread = Array.from({ length: max }, (_, i) =>
      at(now - DAY - Math.floor((i * 28 * DAY) / max)),
    );
    expect(fitsLimits(spread, LIMITS, at(now))).toBe(false);
    // Once the oldest leave the 30-day window, room again.
    expect(fitsLimits(spread, LIMITS, at(now + 2 * DAY))).toBe(true);
  });

  it("says the moment there is room again, not before", () => {
    const now = 100 * DAY;
    // Four counted against three: two have to leave, the second at 12 min.
    const past = [9, 1, 8, 3].map((ago) => at(now - ago * MIN));
    const limits = [
      { window: 20 * MIN, max: 3 },
      { window: 10 * MIN, max: 4 },
    ];
    const ends = limitEnds(past, limits, at(now));
    expect(ends).toEqual(at(now + 12 * MIN));
    expect(fitsLimits(past, limits, at(now + 12 * MIN - 1))).toBe(false);
    expect(fitsLimits(past, limits, at(now + 12 * MIN))).toBe(true);
  });
});

const used = (count: number) =>
  Array.from({ length: count }, () => ({ reservedUntil: null }));

describe("fitsFreeDrafts (once per account)", () => {
  const now = 100 * DAY;
  const held = (ms: number) => ({ reservedUntil: at(now + ms) });

  it("gives draft 20 and refuses draft 21", () => {
    expect(fitsFreeDrafts(used(19), at(now))).toBe("fits");
    expect(fitsFreeDrafts(used(20), at(now))).toBe("used");
  });

  it("lets one of two requests at once have draft 20", () => {
    // The other holds it, and may still give it back: wait, not "used up".
    expect(fitsFreeDrafts([...used(19), held(1000)], at(now))).toBe("busy");
  });

  it("frees a draft whose server crashed, on its own", () => {
    const crashed = [...used(19), held(1000)];
    expect(fitsFreeDrafts(crashed, at(now + 999))).toBe("busy");
    expect(fitsFreeDrafts(crashed, at(now + 1000))).toBe("fits");
  });

  it("holds a draft for longer than the server may take to write it", () => {
    expect(DRAFT_TIMEOUT_MS).toBe(30_000);
    expect(FREE_DRAFTS.hold).toBeGreaterThan(DRAFT_TIMEOUT_MS * 2);
  });

  it("stops tries that gave no draft for a day: they cost us money", () => {
    const failed = Array.from({ length: FREE_DRAFTS.tries.max }, () =>
      held(-1000),
    );
    expect(fitsFreeDrafts(failed.slice(1), at(now))).toBe("fits");
    expect(fitsFreeDrafts(failed, at(now))).toBe("paused");
    expect(fitsFreeDrafts(failed, at(now + DAY))).toBe("fits");
  });

  it("counts drafts being written towards the tries, without calling it a pause", () => {
    expect(FREE_DRAFTS.tries.max).toBe(30);
    const failed = Array.from({ length: 28 }, () => held(-1000));
    const one = [...failed, held(1000)];
    expect(fitsFreeDrafts(one, at(now))).toBe("fits");
    // They may still work out: soon, not tomorrow.
    expect(fitsFreeDrafts([...one, held(1000)], at(now))).toBe("busy");
  });
});
