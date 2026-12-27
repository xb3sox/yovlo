import { describe, expect, it } from "vitest";

import { DEFAULT_SETTINGS } from "./storage";

describe("age and risk acknowledgement", () => {
  it("starts unconfirmed: no age, no risk accepted", () => {
    expect(DEFAULT_SETTINGS.adult).toBe(false);
    expect(DEFAULT_SETTINGS.riskAccepted).toBe(false);
  });
});
