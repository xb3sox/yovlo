import { expect } from "@playwright/test";

import { expectAccessible } from "../helpers/axe";
import { dismissPreviewConsent } from "../helpers/preview-consent";
import { test } from "../helpers/worker-user";

/** Synthetic, strict anonymous snapshot; no names, chats or real user data. */
const snapshot = () => {
  const now = Date.now();
  return {
    goal: {
      targetDates: 3,
      datesDone: 1,
      deadline: new Date(now + 7 * 86_400_000).toISOString(),
      createdAt: now,
    },
    dates: [
      {
        stage: "confirmed",
        at: now,
        when: new Date(now + 86_400_000).toISOString(),
      },
    ],
    activity: [
      { kind: "sent", at: now },
      { kind: "like", at: now },
      { kind: "date", at: now },
      ...[3, 7, 4, 8, 5, 9].flatMap((n, i) =>
        Array.from({ length: n }, (_, j) => ({
          kind: j % 3 === 0 ? "like" : "sent",
          at: now - (i + 1) * 86_400_000 - j * 1000,
        })),
      ),
    ],
  };
};

test("dashboard prioritizes sync and dates without mobile overflow", async ({
  page,
  baseURL,
}, testInfo) => {
  test.skip(
    !baseURL || !["localhost", "127.0.0.1"].includes(new URL(baseURL).hostname),
    "Synthetic snapshot requires the local test server",
  );
  test.slow(); // nine page loads: over 20 s in Firefox and WebKit
  const response = await page.request.put(`${baseURL}/api/yovlo/sync`, {
    data: snapshot(),
  });
  expect(response.ok()).toBe(true);
  const total = (label: string) =>
    page
      .locator("dl > div")
      .filter({ has: page.getByText(label, { exact: true }) })
      .locator("dd");
  for (const size of [
    { width: 320, height: 780 },
    { width: 390, height: 844 },
    { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize(size);
    await page.goto("/dashboard");
    const reject = page.getByRole("button", {
      name: "Reject all",
      exact: true,
    });
    if (await reject.isVisible({ timeout: 1000 }).catch(() => false)) {
      await reject.click();
      await expect(reject).toBeHidden();
    }
    await expect(
      page.getByRole("heading", { name: /Last synced/ }),
    ).toBeVisible();
    await expect(
      page.getByText("Linked to the extension", { exact: true }),
    ).toBeVisible();
    await expect(page.getByText(/Data may be out of date/)).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Open Tinder" }),
    ).toHaveAttribute("href", "https://tinder.com/app/recs");
    await expect(page.getByRole("progressbar")).toBeVisible();
    await expect(page.getByText("1 / 3", { exact: true })).toBeVisible();
    await expect(
      page.getByText("Upcoming dates", { exact: true }),
    ).toBeVisible();
    // Likes are not messages: 23 of the 38 entries were sent, one is a date.
    await expect(total("Messages")).toHaveText("23");
    await expect(total("Confirmed dates")).toHaveText("1");
    const plan = page.getByRole("link", { name: /Free drafts left/ });
    await expect(plan).toHaveAttribute("href", "/dashboard/settings/billing");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    );
    expect(overflow).toBe(false);
    await dismissPreviewConsent(page);
    await page.evaluate(() => window.scrollTo(0, 0));
    if (size.width === 1440) {
      const rect = await plan.boundingBox();
      expect(rect && rect.y + rect.height <= size.height).toBe(true);
    }
    await page.screenshot({
      animations: "disabled",
      path: testInfo.outputPath(`dashboard-${size.width}.png`),
      fullPage: size.width === 1440,
    });
  }
  await page
    .context()
    .addCookies([{ name: "locale", value: "ar", url: baseURL! }]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dashboard");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByText("1 / 3", { exact: true })).toHaveAttribute(
    "dir",
    "ltr",
  );
  await dismissPreviewConsent(page);
  await page.screenshot({
    animations: "disabled",
    path: testInfo.outputPath("dashboard-ar-390.png"),
    fullPage: true,
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dashboard");
  await expect(page.locator('[data-slot="personal-sidebar"]')).toBeVisible();
  await dismissPreviewConsent(page);
  await page.screenshot({
    animations: "disabled",
    path: testInfo.outputPath("dashboard-ar-desktop.png"),
    fullPage: true,
  });
  await page
    .context()
    .addCookies([{ name: "locale", value: "en", url: baseURL! }]);
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Switch light or dark" }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await dismissPreviewConsent(page);
  await page.screenshot({
    animations: "disabled",
    path: testInfo.outputPath("dashboard-dark.png"),
    fullPage: true,
  });
  await page.getByRole("button", { name: "Switch light or dark" }).click();
  await page
    .context()
    .addCookies([{ name: "locale", value: "ar", url: baseURL! }]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dashboard/settings");
  // The language switch keeps its order in Arabic, and works from the keyboard.
  const arabic = page.getByRole("button", { name: "العربية", exact: true });
  const english = page.getByRole("button", { name: "English", exact: true });
  await expect(arabic).toHaveAttribute("aria-pressed", "true");
  const [left, right] = [
    await english.boundingBox(),
    await arabic.boundingBox(),
  ];
  expect(left && right && left.x < right.x).toBe(true);
  await english.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await page
    .context()
    .addCookies([{ name: "locale", value: "en", url: baseURL! }]);
  const deleted = await page.request.delete(`${baseURL}/api/yovlo/sync`, {
    headers: { Origin: baseURL! },
  });
  expect(deleted.ok()).toBe(true);
  expect(
    await (await page.request.get(`${baseURL}/api/yovlo/sync`)).json(),
  ).toBeNull();
  await page.goto("/dashboard");
  await expect(page.getByText("Not linked yet", { exact: true })).toBeVisible();
  await dismissPreviewConsent(page);
  await page.screenshot({
    path: testInfo.outputPath("dashboard-empty.png"),
    fullPage: true,
    animations: "disabled",
  });
});

test("the dashboard finds out by itself that it was linked", async ({
  page,
  baseURL,
}) => {
  test.skip(
    !baseURL || !["localhost", "127.0.0.1"].includes(new URL(baseURL).hostname),
    "Synthetic snapshot requires the local test server",
  );
  await page.request.delete(`${baseURL}/api/yovlo/sync`, {
    headers: { Origin: baseURL! },
  });
  await page.goto("/dashboard");
  await expect(page.getByText("Not linked yet", { exact: true })).toBeVisible();
  const linked = await page.request.put(`${baseURL}/api/yovlo/sync`, {
    data: { goal: null, dates: [], activity: [] },
  });
  expect(linked.ok()).toBe(true);
  await expect(
    page.getByText("Linked to the extension", { exact: true }),
  ).toBeVisible({ timeout: 20_000 });
  await page.request.delete(`${baseURL}/api/yovlo/sync`, {
    headers: { Origin: baseURL! },
  });
});

test("a dashboard left open stops asking whether it was linked", async ({
  page,
  baseURL,
}) => {
  test.skip(
    !baseURL || !["localhost", "127.0.0.1"].includes(new URL(baseURL).hostname),
    "Synthetic snapshot requires the local test server",
  );
  await page.request.delete(`${baseURL}/api/yovlo/sync`, {
    headers: { Origin: baseURL! },
  });
  await page.clock.install();
  await page.goto("/dashboard");
  await expect(page.getByText("Not linked yet", { exact: true })).toBeVisible();
  await page.waitForLoadState("networkidle");
  let reads = 0;
  page.on("request", (request) => {
    if (
      request.headers().rsc &&
      new URL(request.url()).pathname.endsWith("/dashboard")
    )
      reads += 1;
  });
  await page.clock.runFor(11_000);
  await expect.poll(() => reads).toBeGreaterThan(0);
  // Without a limit this would be about 120 reads.
  await page.clock.runFor(20 * 60_000);
  await page.waitForLoadState("networkidle");
  expect(reads).toBeLessThan(40);
});

for (const [locale, colorScheme] of [
  ["en", "light"],
  ["ar", "dark"],
] as const) {
  test(`dashboard pages are accessible (${locale}, ${colorScheme})`, async ({
    page,
    baseURL,
  }) => {
    test.skip(
      !baseURL ||
        !["localhost", "127.0.0.1"].includes(new URL(baseURL).hostname),
      "Synthetic snapshot requires the local test server",
    );
    test.slow(); // four pages with every row open
    await page.request.delete(`${baseURL}/api/yovlo/sync`, {
      headers: { Origin: baseURL! },
    });
    await page
      .context()
      .addCookies([{ name: "locale", value: locale, url: baseURL! }]);
    await page.goto("/dashboard");
    await dismissPreviewConsent(page);
    await page.evaluate(
      (theme) => localStorage.setItem("theme", theme),
      colorScheme,
    );
    const check = async (path: string) => {
      await page.goto(`/dashboard${path}`);
      await expect(page.locator("html")).toHaveClass(new RegExp(colorScheme));
      await page.waitForLoadState("networkidle");
      for (const row of await page.locator("main details > summary").all()) {
        await row.click();
      }
      await expectAccessible(page);
    };
    // Home has two states: not linked yet, and linked with everything on it.
    await check("");
    const linked = await page.request.put(`${baseURL}/api/yovlo/sync`, {
      data: snapshot(),
    });
    expect(linked.ok()).toBe(true);
    await check("");
    await expect(page.getByRole("progressbar")).toBeVisible();
    await check("/settings");
    await check("/settings/billing");
    await page.request.delete(`${baseURL}/api/yovlo/sync`, {
      headers: { Origin: baseURL! },
    });
  });
}
