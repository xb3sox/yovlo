import { expect } from "@playwright/test";

import ar from "../../../../packages/i18n/src/translations/ar/extension.json" with { type: "json" };
import en from "../../../../packages/i18n/src/translations/en/extension.json" with { type: "json" };
import { test } from "../fixtures/extension";
import {
  brandTheme,
  expectNoA11yViolations,
  watchErrors,
} from "../helpers/a11y";

import type { Page } from "@playwright/test";

/** The chat screen shows what the reply is built on, and where it leads. */

const TEXTS = {
  en: {
    mine: "Welcome to town! Found a good spot yet?",
    theirs:
      "Not yet! I just moved here, so I'm still exploring. Free on Saturday though, and I love coffee",
    facts: [
      ["Loves coffee", "i love coffee"],
      ["Free Saturday", "free on Saturday"],
      ["New in town", "I just moved here"],
      ["Has a dog", "my dog is the best"],
    ],
    reply:
      "Then Saturday is for fixing your coffee situation. Flat white or iced?",
    other: "A new city without a coffee spot? That's an emergency",
    why: "They're new here, love coffee and are free Saturday",
  },
  ar: {
    mine: "نورتي المدينة! لقيتي مكان حلو؟",
    theirs: "لسا! توني نقلت هنا وقاعدة أكتشف. فاضية يوم السبت، وأحب القهوة",
    facts: [
      ["حب القهوة", "أحب القهوة"],
      ["وقت فراغ يوم السبت", "فاضية يوم السبت"],
      ["انتقال حديث للمدينة", "توني نقلت هنا"],
      ["تربية كلب", "كلبي أحلى شي"],
    ],
    reply: "أجل السبت يوم حل أزمة القهوة. لاتيه ولا قهوة سعودية؟",
    other: "مدينة جديدة بدون مكان قهوة؟ هذي حالة طارئة",
    why: "انتقال جديد وحب للقهوة ووقت فراغ يوم السبت",
  },
} as const;

const open = async (
  page: Page,
  extensionId: string,
  locale: keyof typeof TEXTS,
  mode: "light" | "dark" = "light",
) => {
  const l = TEXTS[locale];
  await page.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  await page.evaluate((data) => chrome.storage.local.set(data), {
    uiLocale: locale,
    theme: brandTheme(mode),
    settings: { onboarded: true, disclosureAccepted: 1, locale },
    conversations: [
      {
        matchId: "m-lea",
        name: "Lea",
        messages: [
          { role: "me", content: l.mine },
          { role: "them", content: l.theirs },
        ],
        updatedAt: Date.now() - 60_000,
        insight: {
          summary: l.facts[2][0],
          interests: l.facts.map(([text]) => text),
          vibe: "",
          dateIdeas: [],
          redFlags: [],
          facts: l.facts.map(([text, quote]) => ({ text, quote })),
          messages: 2,
          at: Date.now() - 60_000,
        },
        draft: {
          text: l.reply,
          at: Date.now(),
          options: [l.reply, l.other],
          why: l.why,
        },
      },
    ],
  });
  await page.reload();
  await page.locator('[data-match="m-lea"]').click();
};

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

for (const [locale, copy] of [
  ["en", en],
  ["ar", ar],
] as const) {
  const l = TEXTS[locale];

  test(`the chat shows what it is built on (${locale})`, async ({
    context,
    extensionId,
  }, info) => {
    const page = await context.newPage();
    const errors = watchErrors(page);
    await page.setViewportSize({ width: 380, height: 700 });
    await open(page, extensionId, locale);

    // Who, and what the reply is for.
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Lea");
    await expect(
      page.getByText(
        copy.chat.nextStep.replace("{{step}}", copy.chat.step.common),
      ),
    ).toBeVisible();

    // Only what is in the chat: nobody mentioned a dog.
    const known = page.getByRole("region", { name: copy.chat.remembers });
    await expect(known.getByRole("listitem")).toHaveText(
      l.facts.slice(0, 3).map(([text]) => text),
    );
    await expect(page.getByText(l.why)).toBeVisible();
    await expectNoA11yViolations(page, `chat ${locale}`);
    await page.screenshot({ path: info.outputPath(`chat-${locale}.png`) });

    // Their own words, one tap away.
    const [fact] = l.facts[0];
    await button(page, fact).click();
    const proof = page.getByRole("dialog", {
      name: copy.chat.theySaid.replace("{{name}}", "Lea"),
    });
    await expect(proof).toContainText(l.theirs);
    await expectNoA11yViolations(page, `proof ${locale}`);
    await page.screenshot({ path: info.outputPath(`proof-${locale}.png`) });
    await page.keyboard.press("Escape");
    await expect(button(page, fact)).toBeFocused();

    // Wrong? It goes, with what the reply said about it, until Undo.
    await page.keyboard.press("Enter");
    await proof.getByRole("button", { name: copy.chat.removeFact }).click();
    await expect(button(page, fact)).toHaveCount(0);
    await expect(page.getByText(l.why)).toHaveCount(0);
    const undo = known.getByRole("button", { name: copy.chat.undoChoice });
    await expect(undo).toBeFocused();
    await expectNoA11yViolations(page, `removed ${locale}`);
    await page.screenshot({ path: info.outputPath(`removed-${locale}.png`) });
    // Looking at another fact goes back to that one, not to Undo.
    const [second] = l.facts[1];
    await button(page, second).click();
    await expect(proof).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(button(page, second)).toBeFocused();
    await undo.click();
    await expect(button(page, fact)).toBeVisible();
    await expect(undo).toHaveCount(0);
    await expect(
      known.getByRole("heading", { name: copy.chat.remembers }),
    ).toBeFocused();

    // Tone lives in Adjust.
    await button(page, copy.chat.adjust).click();
    await expect(
      page.getByRole("menuitemradio", { checked: true }),
    ).toHaveCount(1);
    await expectNoA11yViolations(page, `adjust ${locale}`);
    await page.screenshot({ path: info.outputPath(`adjust-${locale}.png`) });
    await page.keyboard.press("Escape");
    expect(errors).toEqual([]);
  });

  test(`undoing the only fact keeps the keyboard in place (${locale})`, async ({
    context,
    extensionId,
  }) => {
    const page = await context.newPage();
    await open(page, extensionId, locale);
    await page.evaluate(async () => {
      const { conversations } = await chrome.storage.local.get<{
        conversations: { insight: { facts: unknown[] } }[];
      }>("conversations");
      const [c] = conversations;
      c!.insight.facts = c!.insight.facts.slice(0, 1);
      await chrome.storage.local.set({ conversations });
    });
    const known = page.getByRole("region", { name: copy.chat.remembers });
    await expect(known.getByRole("listitem")).toHaveCount(1);
    await button(page, l.facts[0][0]).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: copy.chat.removeFact })
      .click();
    await expect(known.getByRole("listitem")).toHaveCount(0);
    await known.getByRole("button", { name: copy.chat.undoChoice }).click();
    await expect(known.getByRole("listitem")).toHaveCount(1);
    await expect(
      known.getByRole("heading", { name: copy.chat.remembers }),
    ).toBeFocused();
  });

  test(`the reason stays with its own words (${locale})`, async ({
    context,
    extensionId,
  }) => {
    const page = await context.newPage();
    await page.setViewportSize({ width: 380, height: 700 });
    await open(page, extensionId, locale);
    const box = page.getByRole("textbox", { name: copy.chat.suggested });
    const why = page.getByText(l.why);
    await expect(why).toBeVisible();
    // Another version of the same answer has the same reason.
    await button(page, copy.chat.versionAfter).click();
    await expect(box).toHaveValue(l.other);
    await expect(why).toBeVisible();
    // The user's own words don't.
    await box.fill("My own words");
    await expect(why).toHaveCount(0);
  });

  for (const mode of ["light", "dark"] as const)
    test(`the smallest panel fits it (${locale}, ${mode})`, async ({
      context,
      extensionId,
    }, info) => {
      const page = await context.newPage();
      await page.setViewportSize({ width: 320, height: 560 });
      await open(page, extensionId, locale, mode);
      await expect(page.getByText(l.why)).toBeVisible();
      const send = button(page, copy.chat.send);
      await expect(send).toBeInViewport({ ratio: 1 });
      // The whole reply and its reason, above the buttons.
      const foot = await send.boundingBox();
      const adjust = await button(page, copy.chat.adjust).boundingBox();
      expect(adjust!.y + adjust!.height).toBeLessThanOrEqual(foot!.y);
      await expectNoA11yViolations(page, `small ${locale} ${mode}`);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        ),
      ).toBeLessThanOrEqual(0);
      await page.screenshot({
        path: info.outputPath(`small-${locale}-${mode}.png`),
      });
    });
}
