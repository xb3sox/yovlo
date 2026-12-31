import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import {
  faqQuestions,
  getFaqAnswer,
  leavesItems,
  sampleDate,
  switchedOnItems,
} from "./content";
import heroWords from "./hero-words.json";
import words from "./words.json";

const root = resolve(import.meta.dirname, "../../../../../..");
const locales = ["en", "ar"] as const;

const marketing = (locale: string): Record<string, unknown> =>
  JSON.parse(
    readFileSync(
      resolve(root, `packages/i18n/src/translations/${locale}/marketing.json`),
      "utf8",
    ),
  ) as Record<string, unknown>;

const lookup = (tree: unknown, key: string): unknown =>
  key
    .split(".")
    .reduce<unknown>(
      (node, part) =>
        node && typeof node === "object"
          ? (node as Record<string, unknown>)[part]
          : undefined,
      tree,
    );

const homeKeys = [
  "home.seo.title",
  "home.seo.description",
  "product.title",
  "hero.headline.lead",
  "hero.headline.accent",
  "hero.lede",
  "hero.under",
  "product.description",
  "disclaimer",
  "dataFlow.title",
  "dataFlow.description",
  "dataFlow.stays.title",
  "dataFlow.ai",
  "dataFlow.off",
  "dataFlow.more",
  "dataFlow.link",
  ...["stays", "ai", "off"].map((key) => `dataFlow.short.${key}`),
  ...leavesItems.map((key) => `dataFlow.leaves.items.${key}`),
  "limits.title",
  "limits.body",
  "limits.link",
  "limits.control",
  "pricingSummary.title",
  "pricingSummary.body",
  "pricingSummary.free",
  "pricingSummary.link",
  "cta.description",
  "cta.draft",
  "faq.title",
  "getExtension.chrome",
  "getExtension.edge",
  "getExtension.waitlist",
  ...faqQuestions.flatMap((key) => [
    `faq.question.${key}.question`,
    `faq.question.${key}.answer`,
  ]),
  "faq.question.whichAi.answerFree",
];

/** The headlines that are drawn, line by line: light first, then black. */
const drawnTitles = [
  "landing.why.title",
  "landing.voice.title",
  "landing.close.title",
  "limits.title",
  "dataFlow.title",
  "pricingSummary.title",
  "faq.title",
];

const flatten = (tree: unknown): string[] =>
  typeof tree === "string"
    ? [tree]
    : tree && typeof tree === "object"
      ? Object.values(tree).flatMap(flatten)
      : [];

describe("home page content", () => {
  it.each(locales)("has every home string in %s, branded YOVLO", (locale) => {
    const tree = marketing(locale);
    expect(flatten(lookup(tree, "landing")).length).toBeGreaterThan(60);
    const missing = homeKeys.filter(
      (key) => typeof lookup(tree, key) !== "string",
    );
    const offBrand = homeKeys.filter((key) =>
      /sway|turbostarter/i.test(String(lookup(tree, key))),
    );
    expect(missing).toEqual([]);
    expect(offBrand).toEqual([]);
  });

  it.each(locales)(
    "offers no paid AI in the %s FAQ until Plus sells",
    (locale) => {
      const answers = (isPlusOnSale: boolean) =>
        faqQuestions
          .map((key) =>
            lookup(marketing(locale), getFaqAnswer(key, isPlusOnSale)),
          )
          .join(" ");
      const paid = /paid plan|plan de pago|الخطة المدفوعة|Plus/;
      expect(answers(true)).toMatch(paid);
      expect(answers(false)).not.toMatch(paid);
    },
  );

  it.each(locales)("ships no template testimonials in %s", (locale) => {
    expect(marketing(locale)).not.toHaveProperty("testimonials");
  });

  it("says YOVLO is not affiliated with Tinder", () => {
    expect(lookup(marketing("en"), "disclaimer")).toMatch(
      /not affiliated with or endorsed by Tinder or Match Group/,
    );
  });

  it("ships only the pictures we made, each under 350 KB", () => {
    expect(existsSync(resolve(root, "apps/web/public/images/editorial"))).toBe(
      false,
    );
    const folder = resolve(root, "apps/web/public/images/home");
    expect(readdirSync(folder).sort()).toEqual([
      "cactus.webp",
      "chair.webp",
      "date.webp",
      "ghost.webp",
      "lea.webp",
      "noa.webp",
      "omar.webp",
      "sami.webp",
      "snail.webp",
      "words-ar.svg",
      "words-en.svg",
    ]);
    const heavy = readdirSync(folder).filter(
      (file) => statSync(resolve(folder, file)).size > 350_000,
    );
    expect(heavy).toEqual([]);
  });

  it.each([
    ["en", /AI-made/, /not users/, /made up/],
    ["ar", /مولّدة بالذكاء الاصطناعي/, /ليسوا مستخدمين/, /خيالية/],
  ] as const)(
    "says the people are AI-made and the chats made up (%s)",
    (locale, ...facts) => {
      for (const fact of facts)
        expect(lookup(marketing(locale), "landing.live.sample")).toMatch(fact);
    },
  );

  it("never claims an automatic send for an invitation", () => {
    const step = (mode: string) =>
      flatten(lookup(marketing("en"), `landing.live.steps.${mode}.agree`));
    expect(step("auto").join(" ")).toMatch(/You send the invite/);
    expect(lookup(marketing("en"), "landing.live.risk")).toMatch(
      /Autopilot never sends an invite/,
    );
    expect(step("you").join(" ")).not.toMatch(/automatically|on its own/i);
  });

  it.each([
    ["en", /Saturday/],
    ["ar", /السبت/],
  ] as const)("tells one story, about one Saturday (%s)", (locale, day) => {
    const tree = marketing(locale);
    expect(sampleDate(locale, { weekday: "long" })).toMatch(day);
    for (const key of ["draft", "yes", "autoYes", "invite", "free"])
      expect(lookup(tree, `landing.chat.${key}`)).toMatch(day);
    for (const { text } of Object.values(
      lookup(tree, "landing.voice.accents") as Record<string, { text: string }>,
    ))
      expect(text).toMatch(day);
  });

  // The headlines are shapes. A new word without a shape falls back to the
  // reading face, so a changed headline must bring its shapes along.
  it.each(locales)("has a shape for every word of a drawn title (%s)", (l) => {
    const tree = marketing(l);
    const shapes: Record<string, unknown> = words[l];
    const missing = (text: unknown, isLight: boolean) =>
      String(text)
        .split(" ")
        .map((word) => `${isLight ? "light" : "black"} ${word}`)
        .filter((key) => !(key in shapes));
    const lines = drawnTitles.flatMap((key) =>
      String(lookup(tree, key))
        .split("\n")
        .flatMap((line, i) => missing(line, i === 0)),
    );
    const cards = ["dry", "late", "silent", "stuck"].flatMap((key) =>
      missing(lookup(tree, `landing.why.cards.${key}.title`), false),
    );
    expect([
      ...lines,
      ...cards,
      ...missing(lookup(tree, "landing.live.title"), true),
      ...missing(lookup(tree, "landing.live.you"), false),
      ...missing(lookup(tree, "landing.live.auto"), false),
    ]).toEqual([]);
    // Numbers are 0-9 in both languages, so both use the English shapes.
    for (const number of ["10", "0", "20"]) {
      expect(words.en).toHaveProperty([`black ${number}`]);
      expect(words.ar).not.toHaveProperty([`black ${number}`]);
    }
    expect(
      heroWords[l].map((line) =>
        line
          .filter((word) => !("only" in word) || word.only !== "slim")
          .map((word) => word.text)
          .join(" "),
      ),
    ).toEqual([
      lookup(tree, "hero.headline.lead"),
      lookup(tree, "hero.headline.accent"),
    ]);
  });

  it("keeps the automation limits: off, 10 seconds, one Pause", () => {
    expect(lookup(marketing("en"), "limits.control")).toMatch(
      /Autopilot is off until.*10 seconds to cancel.*one Pause/,
    );
  });

  it.each(locales)("says sync and stats are off by default (%s)", (locale) => {
    const off = /off by default|متوقفة افتراضيًا/;
    for (const item of switchedOnItems)
      expect(
        lookup(marketing(locale), `dataFlow.leaves.items.${item}`),
      ).toMatch(off);
  });

  it("never uses a word the brand bans", () => {
    const banned =
      /guarantee|undetectable|safe automation|hack|unlock|effortless/i;
    const offVoice = homeKeys.filter((key) =>
      banned.test(String(lookup(marketing("en"), key))),
    );
    expect(offVoice).toEqual([]);
    expect(
      flatten(lookup(marketing("en"), "landing")).filter((text) =>
        banned.test(text),
      ),
    ).toEqual([]);
  });

  it("says plainly that Tinder may act against automation", () => {
    expect(lookup(marketing("en"), "limits.body")).toMatch(
      /Tinder may warn, limit or ban/,
    );
  });

  it.each([
    ["en", "not available in the EU, EEA and UK"],
    ["ar", "غير متاح في الاتحاد الأوروبي"],
  ] as const)("says where Autopilot is not offered (%s)", (locale, text) => {
    for (const key of ["limits.body", "safety.control.body"])
      expect(lookup(marketing(locale), key)).toContain(text);
  });

  it("names the kinds of data a hosted AI receives and what sync uploads", () => {
    const en = marketing("en");
    const ai = String(lookup(en, "dataFlow.leaves.items.draft"));
    for (const kind of [
      // Every path out: `draftFor`, `generateInsight`, `describePhoto` (ai.ts).
      /drafts/,
      /chat summaries/,
      /photo notes/,
      /profile checks/,
      // Auto mode can fall back to a hosted AI, so only a local-only setup is promised.
      /With only a local AI set up/,
      // What those prompts carry.
      /names/,
      /profile text/,
      /chat messages/,
      /notes/,
      /date plans/,
      /main photo/,
      /profile, handles and writing style/,
    ]) {
      expect(ai).toMatch(kind);
    }
    expect(lookup(en, "dataFlow.leaves.items.sync")).toMatch(
      /log of actions with their time/,
    );
    // Signed-in usage stats carry the account id, so they are not anonymous.
    expect(lookup(en, "dataFlow.leaves.items.stats")).not.toMatch(/anonymous/);
    // Sync uploads activity entries, so the log is never listed as device-only.
    expect(lookup(en, "dataFlow.short.stays")).not.toMatch(/\blog\b/);
  });

  it("never says chats stay in the browser without saying what a draft sends", () => {
    const absolute =
      /stay in your browser|se quedan en tu navegador|تبقى في متصفحك/;
    expect(
      locales.flatMap((locale) =>
        flatten(marketing(locale)).filter((text) => absolute.test(text)),
      ),
    ).toEqual([]);
  });
});
