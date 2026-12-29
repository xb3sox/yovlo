import { expect, test } from "@playwright/test";

import type { Page } from "@playwright/test";

/** A prop only the lazily loaded consent code passes (consent-root.tsx). */
const CONSENT_CODE = "hideBranding";

/** Fails the consent file, as a blocker or a dropped connection does. */
const blockConsentCode = async (page: Page) => {
  const blocked: string[] = [];
  await page.route("**/_next/static/**", async (route) => {
    if (route.request().resourceType() !== "script") return route.continue();
    const response = await route.fetch();
    if (!(await response.text()).includes(CONSENT_CODE))
      return route.fulfill({ response });
    blocked.push(route.request().url());
    return route.abort();
  });
  return blocked;
};

/** Requests to analytics, or to any other computer. */
const watchTrackers = (page: Page) => {
  const requests: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (!url.protocol.startsWith("http")) return;
    if (url.hostname !== "localhost" || url.pathname.includes("/_vercel/"))
      requests.push(request.url());
  });
  return requests;
};

for (const path of ["/", "/pricing", "/auth/login"]) {
  test(`${path} still works when the consent file fails`, async ({ page }) => {
    const blocked = await blockConsentCode(page);
    const trackers = watchTrackers(page);
    await page.goto(path);
    await expect.poll(() => blocked.length).toBeGreaterThan(0);
    await page.waitForLoadState("networkidle");

    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText("Something went wrong")).toHaveCount(0);

    // Home asks nobody else for anything; other pages have their own services.
    const before = [...trackers];
    if (path === "/") expect(before).toEqual([]);

    // Accepting cannot start analytics without the code that records it.
    await page.getByTestId("consent-banner-accept-button").click();
    await expect(page.getByTestId("consent-banner-card")).toBeHidden();
    await page.waitForTimeout(500); // a late request would show by now
    expect(trackers).toEqual(before);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });
}
