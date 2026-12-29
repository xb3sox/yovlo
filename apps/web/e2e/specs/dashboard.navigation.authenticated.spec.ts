import { expect, test } from "@playwright/test";

import { dismissPreviewConsent } from "../helpers/preview-consent";

import type { Page } from "@playwright/test";

const isTooWide = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth > innerWidth);

test("three plain links lead everywhere, and settings are on one page", async ({
  page,
  baseURL,
}, testInfo) => {
  test.skip(
    !baseURL || !["localhost", "127.0.0.1"].includes(new URL(baseURL).hostname),
    "Local synthetic user only",
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dashboard");
  await dismissPreviewConsent(page);
  const nav = page.locator('[data-slot="sidebar-content"]');
  await expect(nav.getByRole("link")).toHaveText([
    "Home",
    "Billing",
    "Settings",
  ]);
  for (const [name, url] of [
    ["Settings", /\/dashboard\/settings$/],
    ["Billing", /\/dashboard\/settings\/billing$/],
    ["Home", /\/dashboard$/],
  ] as const) {
    const link = nav.getByRole("link", { name, exact: true });
    await link.click();
    await expect(page).toHaveURL(url);
    await expect(link).toHaveAttribute("aria-current", "page");
    await expect(nav.locator("[aria-current=page]")).toHaveCount(1);
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
    expect(await isTooWide(page)).toBe(false);
  }

  // The old security address still works, and keeps what came with it.
  await page.goto("/dashboard/settings/security?error=test");
  await expect(page).toHaveURL(/\/dashboard\/settings\?error=test$/);
  await expect(page.locator("#user-edit-name")).toBeVisible();
  await expect(page.locator("#user-edit-email")).toBeVisible();
  await page.screenshot({
    animations: "disabled",
    fullPage: true,
    path: testInfo.outputPath("settings.png"),
  });
  await page.locator("summary", { hasText: "Devices" }).click();
  const browserLabel = testInfo.project.name.startsWith("firefox")
    ? /Firefox/
    : testInfo.project.name.startsWith("safari")
      ? /Safari/
      : /Chrome/;
  await expect(
    page.getByText(browserLabel).filter({ visible: true }).first(),
  ).toBeVisible();
  for (const name of [
    "Password",
    "Two-step sign-in",
    "Connected accounts",
    "Delete account",
  ])
    await page.locator("summary", { hasText: name }).click();
  await expect(
    page.getByRole("switch", { name: "Two-step sign-in" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Delete account", exact: true }),
  ).toBeVisible();
  await page.screenshot({
    animations: "disabled",
    fullPage: true,
    path: testInfo.outputPath("settings-open.png"),
  });

  await page.setViewportSize({ width: 320, height: 780 });
  await page.goto("/dashboard");
  await page
    .locator('[data-slot="personal-mobile-nav"]')
    .getByRole("link", { name: "Settings", exact: true })
    .click();
  await expect(page.locator("#user-edit-name")).toBeVisible();
  expect(await isTooWide(page)).toBe(false);
  await page.screenshot({
    animations: "disabled",
    path: testInfo.outputPath("mobile-settings.png"),
  });
  await page.getByRole("button", { name: "العربية", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("#user-edit-name")).toBeVisible();
  expect(await isTooWide(page)).toBe(false);
  await page.screenshot({
    animations: "disabled",
    path: testInfo.outputPath("mobile-ar-settings.png"),
  });
  await page
    .context()
    .addCookies([{ name: "locale", value: "en", url: baseURL! }]);
});
