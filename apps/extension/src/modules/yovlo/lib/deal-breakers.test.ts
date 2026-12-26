import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { dealBreakerLabel } from "./deal-breakers";

import type { TranslationKey } from "./i18n";

const translate = (locale: string) => {
  const strings: unknown = JSON.parse(
    readFileSync(
      resolve(
        import.meta.dirname,
        `../../../../../../packages/i18n/src/translations/${locale}/extension.json`,
      ),
      "utf8",
    ),
  );
  return (key: TranslationKey) =>
    String(
      key
        .split(".")
        .reduce<unknown>(
          (node, part) => (node as Record<string, unknown>)[part],
          strings,
        ),
    );
};

describe("a deal-breaker in the user's language", () => {
  it.each([
    ["en", "smoker", "smoker"],
    ["es", "smoker", "fuma"],
    ["ar", "smoker", "مدخّن/ة"],
    ["ar", "long distance", "علاقة عن بُعد"],
  ])("names a suggested one in %s: %s", (locale, value, text) => {
    expect(dealBreakerLabel(value, translate(locale))).toBe(text);
  });

  it("keeps the user's own words as typed", () => {
    expect(dealBreakerLabel("techno", translate("ar"))).toBe("techno");
    expect(dealBreakerLabel("toString", translate("ar"))).toBe("toString");
  });
});
