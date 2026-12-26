import { describe, expect, it } from "vitest";

import ar from "../../../../../../packages/i18n/src/translations/ar/extension.json" with { type: "json" };
import en from "../../../../../../packages/i18n/src/translations/en/extension.json" with { type: "json" };
import es from "../../../../../../packages/i18n/src/translations/es/extension.json" with { type: "json" };

/** Promises the brand guide bans, in the panel's three languages. */
const BANNED =
  /better matches|unlock|mejores matches,|desbloque|مطابقات أفضل|فتح قفل/i;

/** YOVLO never swipes. Allowed: counts of the past, and Tinder's own screen. */
const SWIPES = {
  en: /swip/i,
  es: /desliz|swipe/i,
  ar: /سحب|سحبة/,
} as const;
const MAY_SAY_SWIPE = new Set([
  "insights.swiped",
  "impression.noCard",
  "swipeOff.title",
  "swipeOff.desc",
]);

const textsOf = (value: unknown, path = ""): [string, string][] =>
  typeof value === "string"
    ? [[path, value]]
    : Object.entries(value ?? {}).flatMap(([key, next]) =>
        textsOf(next, path ? `${path}.${key}` : key),
      );

const LOCALES = [
  ["en", en, /ban your account/, /anonymous/i, /linked to your account/],
  ["es", es, /bloquear tu cuenta/, /anónim/i, /vinculado a tu cuenta/],
  ["ar", ar, /يحظره/, /مجهول/, /يُربط بحسابك/],
] as const;

describe.each(LOCALES)(
  "honest panel copy (%s)",
  (locale, copy, ban, anonymous, linked) => {
    it("never says YOVLO swipes", () => {
      const said = textsOf(copy)
        .filter(([key, text]) => SWIPES[locale].test(text) && key !== "")
        .map(([key]) => key);
      expect(said.filter((key) => !MAY_SAY_SWIPE.has(key))).toEqual([]);
    });

    it("promises no better matches and unlocks nothing", () => {
      expect(JSON.stringify(copy)).not.toMatch(BANNED);
    });

    it("says on the welcome step that Tinder may ban the account", () => {
      expect(copy.onb.tinderDesc).toMatch(ban);
    });

    // The code sends the account id with usage stats once signed in.
    it("says usage stats are linked to the account, never anonymous", () => {
      expect(copy.settings.usageDesc).not.toMatch(anonymous);
      expect(copy.settings.usageDesc).toMatch(linked);
    });
  },
);
