import { expect } from "@playwright/test";

import ar from "../../../../packages/i18n/src/translations/ar/extension.json" with { type: "json" };
import en from "../../../../packages/i18n/src/translations/en/extension.json" with { type: "json" };
import { test } from "../fixtures/extension";
import {
  brandTheme,
  expectNoA11yViolations,
  expectTheme,
  watchErrors,
} from "../helpers/a11y";
import { answerRegion } from "../helpers/region";

import type { BrowserContext } from "@playwright/test";

const LOCALES = {
  en: {
    title: "YOVLO writes. You press send.",
    start: "Get started",
    accept: en.disclosure.accept,
    exact: true,
    adult: "I am 18 or older",
  },
  ar: {
    title: null,
    start: "ابدأ",
    accept: ar.disclosure.accept,
    adult: "عمري 18 سنة أو أكثر",
  },
} as const;

/** No live call: a bare page stands in for Tinder. */
const fakeTinder = (context: BrowserContext) =>
  context.route(/^https:\/\/([\w-]+\.)?tinder\.com\//, (route) =>
    route.fulfill({ contentType: "text/html", body: "<main>Tinder</main>" }),
  );

test("side panel opens YOVLO's first run", async ({ context, extensionId }) => {
  const page = await context.newPage();

  await page.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  await expect(page.getByText("YOVLO writes. You press send.")).toBeVisible({
    timeout: 15_000,
  });

  await page.close();
});

test("first run needs 18+ before it starts, and remembers it", async ({
  context,
  extensionId,
}) => {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  const start = page.getByRole("button", { name: "Get started" });
  await expect(start).toBeDisabled({ timeout: 15_000 });
  // A screen reader hears why the button is greyed out, until it is met.
  const reason = page.getByText(en.onb.adultNeeded);
  await expect(reason).toBeVisible();
  await expect(start).toHaveAccessibleDescription(en.onb.adultNeeded);

  await page.getByRole("checkbox", { name: "I am 18 or older" }).click();
  await expect(reason).toHaveCount(0);
  await start.click();
  await expect(page.getByRole("img", { name: "2 of 3" })).toBeVisible();
  const { settings } = await page.evaluate(() =>
    chrome.storage.local.get("settings"),
  );
  expect(settings).toMatchObject({ adult: true });

  await page.close();
});

test("an action on Auto asks once for the Tinder risk checkbox", async ({
  context,
  extensionId,
}) => {
  await browserAi(context, "available");
  const page = await context.newPage();
  const errors = watchErrors(page);
  await page.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  await page.evaluate(() =>
    chrome.storage.local.set({
      settings: { onboarded: true, disclosureAccepted: 1, adult: true },
    }),
  );
  await answerRegion(context, page, true);
  await page.reload();
  await page.locator("[data-dock] button").first().click();
  await page.getByRole("switch", { name: en.autopilot.send }).click();

  const turnOn = page.getByRole("button", { name: "Turn on", exact: true });
  await expect(turnOn).toBeDisabled();
  await expectNoA11yViolations(page, "risk checkbox");
  await expect(page.getByText(en.autopilot.riskDesc)).toBeVisible();
  await page.getByRole("checkbox", { name: en.mode.riskAck }).click();
  await turnOn.click();

  await expect(page.getByRole("checkbox")).toHaveCount(0);
  // The save is async (settings go through the trusted store): wait for it.
  await expect
    .poll(async () => {
      const { settings } = await page.evaluate(() =>
        chrome.storage.local.get("settings"),
      );
      return settings as Record<string, unknown>;
    })
    .toMatchObject({
      riskAccepted: true,
      actions: { chat: "auto", followUp: "auto", swipe: "off" },
    });
  expect(errors).toEqual([]);

  await page.close();
});

// Real strings, so the panel and the test can't drift apart.
const COPY = { en, ar };

/** What the browser says about its own AI, before the panel asks. */
const browserAi = (context: BrowserContext, status: string) =>
  context.addInitScript((answer) => {
    let now = answer;
    Object.defineProperty(globalThis, "LanguageModel", {
      value: {
        availability: () => Promise.resolve(now),
        create: () => {
          now = "available";
          return Promise.resolve({ destroy: () => undefined });
        },
      },
    });
  }, status);

for (const [locale, copy] of Object.entries(COPY))
  for (const mode of ["light", "dark"] as const)
    test(`first run tells the truth, start to finish (${locale}, ${mode})`, async ({
      context,
      extensionId,
    }, testInfo) => {
      test.slow(); // three steps, then Finish opens a (fake) Tinder tab in front
      await fakeTinder(context);
      await browserAi(context, "downloadable");
      const page = await context.newPage();
      const errors = watchErrors(page);
      const check = async (step: string) => {
        await expectNoA11yViolations(page, `setup ${step}`);
        await page.screenshot({
          path: testInfo.outputPath(`first-run-${step}-${locale}-${mode}.png`),
          fullPage: true,
        });
      };
      await page.setViewportSize({ width: 380, height: 760 });
      await page.goto(`chrome-extension://${extensionId}/sidepanel.html`);
      await page.evaluate((data) => chrome.storage.local.set(data), {
        settings: { locale },
        uiLocale: locale,
        theme: brandTheme(mode),
      });
      await page.reload();
      await expectTheme(page, mode);

      // Step 1: the ban risk, and the 18+ checkbox.
      await expect(page.getByText(copy.onb.tinderDesc)).toBeVisible();
      const start = page.getByRole("button", { name: copy.onb.start });
      await expect(start).toBeDisabled();
      await check("welcome");
      await page.getByRole("checkbox", { name: copy.onb.adult }).click();
      await start.click();

      // Step 2: what is read, and a usage switch that is off, not "anonymous".
      for (const text of [
        ...Object.values(copy.disclosure.read),
        ...Object.values(copy.disclosure.share),
        copy.disclosure.local,
        copy.settings.usageDesc,
      ])
        await expect(page.getByText(text)).toBeVisible();
      await expect(
        page.getByRole("switch", { name: copy.settings.usage }),
      ).not.toBeChecked();
      await check("reads");
      await page.getByRole("button", { name: copy.disclosure.accept }).click();

      // Step 3: nobody picks for them, and closing halfway starts here again.
      const computer = page.getByRole("button", { name: copy.onb.ai.computer });
      await expect(computer).toBeVisible();
      await expect(
        page.getByRole("link", { name: copy.settings.ai.cloud }),
      ).toHaveAttribute("href", /\/auth\/login$/);
      await check("ai");
      await page.reload();
      await computer.click();
      await expect(
        page.getByRole("button", { name: copy.settings.title }),
      ).toBeVisible({ timeout: 15_000 });
      const { settings } = await page.evaluate(() =>
        chrome.storage.local.get("settings"),
      );
      expect(settings).toMatchObject({
        onboarded: true,
        actions: { chat: "ask", followUp: "ask", askOut: "ask", swipe: "off" },
      });
      expect(errors).toEqual([]);
      await page.close();
    });

for (const [locale, copy] of Object.entries(COPY))
  test(`first run turns YOVLO Cloud on only with its own yes (${locale})`, async ({
    context,
    extensionId,
  }, testInfo) => {
    test.slow();
    await fakeTinder(context);
    await browserAi(context, "unavailable");
    let isSignedIn = false;
    await context.route("**/api/auth/get-session", (route) =>
      route.fulfill({
        json: isSignedIn
          ? {
              session: { id: "s1", userId: "user-1" },
              user: { id: "user-1", name: "Test", email: "t@example.com" },
            }
          : null,
      }),
    );
    await context.route("**/api/yovlo/cloud", (route) =>
      route.fulfill({
        json: {
          plan: "free",
          cloudAi: false,
          plusOnSale: false,
          freeDrafts: 20,
        },
      }),
    );
    const page = await context.newPage();
    await page.setViewportSize({ width: 320, height: 760 });
    await page.goto(`chrome-extension://${extensionId}/sidepanel.html`);
    await page.evaluate((data) => chrome.storage.local.set(data), {
      settings: { locale, adult: true, disclosureAccepted: 1 },
      uiLocale: locale,
    });
    await page.reload();

    // This browser has no AI of its own: it is not offered.
    const cloud = page.getByRole("link", { name: copy.settings.ai.cloud });
    await expect(cloud).toBeVisible();
    await expect(page.getByText(copy.onb.ai.computer)).toHaveCount(0);
    await cloud.click();
    await expect(page.getByText(copy.onb.ai.otherTab)).toBeVisible();
    await expectNoA11yViolations(page, "setup waiting for sign-in");
    isSignedIn = true;
    // The panel may notice the sign-in first and move on by itself: then there
    // is no button left to press. The next screen is asked for either way.
    await page
      .getByRole("button", { name: copy.onb.ai.back })
      .click({ timeout: 2000 })
      .catch(() => undefined);

    for (const text of [
      copy.onb.cloud.chats,
      copy.onb.cloud.notes,
      copy.onb.cloud.handles,
      copy.onb.cloud.stored,
    ])
      await expect(page.getByText(text)).toBeVisible();
    await expectNoA11yViolations(page, "setup cloud");
    await page.screenshot({
      path: testInfo.outputPath(`first-run-cloud-${locale}.png`),
      fullPage: true,
    });
    const consent = () =>
      page.evaluate(
        async () =>
          (await chrome.storage.local.get("freeConsent")).freeConsent ?? null,
      );
    expect(await consent()).toBeNull();
    await page
      .getByRole("button", { name: copy.onb.cloud.on, exact: true })
      .click();
    await expect(
      page.getByRole("button", { name: copy.settings.title }),
    ).toBeVisible({ timeout: 15_000 });
    expect(await consent()).toBe("user-1");
    await page.close();
  });

for (const [locale, copy] of Object.entries(COPY))
  test(`Autopilot goes back to Copilot where it is not offered (${locale})`, async ({
    context,
    extensionId,
  }, testInfo) => {
    test.slow();
    await browserAi(context, "available");
    const page = await context.newPage();
    const errors = watchErrors(page);
    await page.setViewportSize({ width: 380, height: 760 });
    await page.goto(`chrome-extension://${extensionId}/sidepanel.html`);
    await page.evaluate((data) => chrome.storage.local.set(data), {
      settings: {
        onboarded: true,
        disclosureAccepted: 1,
        adult: true,
        riskAccepted: true,
        locale,
      },
      uiLocale: locale,
    });
    await answerRegion(context, page, true);
    await page.reload();
    await page.locator("[data-dock] button").first().click();
    await page.getByRole("switch", { name: copy.autopilot.send }).click();
    await page
      .getByRole("button", { name: copy.mode.autoOn, exact: true })
      .click();
    const saved = () =>
      page.evaluate(async () => {
        const { settings } = await chrome.storage.local.get("settings");
        return (settings as { actions?: unknown }).actions;
      });
    await expect.poll(saved).toMatchObject({ swipe: "off", chat: "auto" });
    // It runs only once a check that started after the tap is done: at once.
    await expect
      .poll(() =>
        page.evaluate(async () => {
          const { settings, checkedFor } = await chrome.storage.local.get([
            "settings",
            "checkedFor",
          ]);
          const id = (settings as { asked?: { auto?: string } }).asked?.auto;
          return Boolean(
            id && (checkedFor as string[] | undefined)?.includes(id),
          );
        }),
      )
      .toBe(true);

    await answerRegion(context, page, false);

    await expect
      .poll(saved)
      .toEqual({ swipe: "off", chat: "ask", followUp: "ask", askOut: "ask" });
    // Both switches are gone, and the page says why.
    await expect(page.getByRole("switch")).toHaveCount(1);
    await expect(
      page.getByRole("switch", { name: copy.autopilot.drafts }),
    ).toBeVisible();
    await expect(page.getByText(copy.autopilot.regionTitle)).toBeVisible();
    await expectNoA11yViolations(page, `copilot only ${locale}`);
    await page.screenshot({
      path: testInfo.outputPath(`copilot-only-${locale}.png`),
      fullPage: true,
    });
    // The other pages say it too, until it is closed.
    await page.getByRole("button", { name: copy.common.back }).click();
    await page.getByRole("button", { name: copy.settings.title }).click();
    await expect(page.getByText(copy.mode.region)).toHaveCount(1, {
      timeout: 15_000,
    });
    await page.getByRole("button", { name: copy.account.dismiss }).click();
    await expect(page.getByText(copy.mode.region)).toHaveCount(0);
    expect(errors).toEqual([]);
    await page.close();
  });

for (const [locale, l] of Object.entries(LOCALES))
  for (const mode of ["light", "dark"] as const)
    test(`every first-run step is accessible (${locale}, ${mode})`, async ({
      context,
      extensionId,
    }) => {
      test.slow(); // an axe scan per screen
      const page = await context.newPage();
      const errors = watchErrors(page);
      await page.setViewportSize({ width: 380, height: 760 });
      await page.goto(`chrome-extension://${extensionId}/sidepanel.html`);
      // The shipped theme, set explicitly: a checked-in default may differ.
      await page.evaluate((data) => chrome.storage.local.set(data), {
        settings: { locale },
        uiLocale: locale,
        theme: brandTheme(mode),
      });
      await page.reload();
      await expectTheme(page, mode);
      if (l.title) await expect(page.getByText(l.title)).toBeVisible();

      // Three steps: welcome, data disclosure (Accept), who writes.
      const names = [l.start, l.accept];
      for (let step = 1; step <= 3; step += 1) {
        await expect(
          page.getByRole("img", {
            name: new RegExp(String.raw`^${step}\D+3$`),
          }),
        ).toBeVisible();
        await expectNoA11yViolations(page, `first run ${step}`);
        expect(errors).toEqual([]);
        if (step === 1)
          await page.getByRole("checkbox", { name: l.adult }).click();
        if (step < 3)
          await page.getByRole("button", { name: names[step - 1] }).click();
      }

      await page.close();
    });

test("a data-practice change asks an onboarded user to accept again", async ({
  context,
  extensionId,
}) => {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  // Onboarded, but accepted an older disclosure (or none).
  await page.evaluate((data) => chrome.storage.local.set(data), {
    settings: { onboarded: true, disclosureAccepted: 0, locale: "en" },
  });
  await page.reload();
  const accept = page.getByRole("button", {
    name: en.disclosure.accept,
    exact: true,
  });
  await expect(accept).toBeVisible();
  await expect(
    page.getByRole("link", { name: en.disclosure.policy }),
  ).toBeVisible();
  await expectNoA11yViolations(page, "data disclosure");
  await accept.click();
  await expect(accept).toBeHidden();
  await page.close();
});

test("finishing the first run takes Tinder off the profile page", async ({
  context,
  extensionId,
}) => {
  await fakeTinder(context);
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  const tinder = await context.newPage();
  await tinder.goto("https://tinder.com/app/profile");

  await page.getByRole("checkbox", { name: LOCALES.en.adult }).click();
  for (const name of [LOCALES.en.start, LOCALES.en.accept, en.onb.ai.skip])
    await page.getByRole("button", { name, exact: true }).click();

  await expect(tinder).toHaveURL("https://tinder.com/app/recs", {
    timeout: 15_000, // waits for a profile import first
  });
  await expect(page.getByRole("button", { name: "Settings" })).toBeVisible();
});

test("one tap switches the language, at the start and in Settings", async ({
  context,
  extensionId,
}) => {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  // Spanish was a panel language once: whoever picked it reads English now.
  await page.evaluate((data) => chrome.storage.local.set(data), {
    settings: { locale: "es" },
    uiLocale: "es",
  });
  await page.reload();
  const root = page.locator("html");
  const pick = (name: string) => page.getByRole("radio", { name, exact: true });
  await expect(root).toHaveAttribute("lang", "en");
  await expect(pick("English")).toBeChecked();
  await expect(page.getByRole("radio")).toHaveCount(2);
  await pick("العربية").click();
  await expect(root).toHaveAttribute("lang", "ar");
  await expect(root).toHaveAttribute("dir", "rtl");
  await expect(page.getByRole("button", { name: ar.onb.start })).toBeVisible();

  // Saved, and nothing still being saved, before the test writes there itself.
  await expect
    .poll(() =>
      page.evaluate(
        async () =>
          (
            await chrome.storage.local.get<{ settings: { locale: string } }>(
              "settings",
            )
          ).settings.locale,
      ),
    )
    .toBe("ar");
  await page.reload();
  await expect(page.getByRole("button", { name: ar.onb.start })).toBeVisible();
  await page.evaluate((data) => chrome.storage.local.set(data), {
    settings: { onboarded: true, disclosureAccepted: 1, adult: true },
  });
  await page.reload();
  await page.getByRole("button", { name: ar.settings.title }).click();
  await pick("English").click();
  await expect(
    page.getByRole("heading", { name: en.settings.title, exact: true }),
  ).toBeVisible();
  await expect(root).toHaveAttribute("dir", "ltr");
  await page.close();
});
