import { expect } from "@playwright/test";

import en from "../../../../packages/i18n/src/translations/en/extension.json" with { type: "json" };
import { test } from "../fixtures/extension";
import { expectNoA11yViolations, watchErrors } from "../helpers/a11y";
import { answerRegion } from "../helpers/region";

import type { Page } from "@playwright/test";

/** A made-up swipe stack at Tinder's address, with Tinder's own shortcuts. */
const STACK = `<!doctype html><html><head><meta charset="utf-8"></head><body>
<main></main><script>
window.pressed = [];
let n = 0, open = false;
const main = document.querySelector("main");
const draw = () => {
  main.innerHTML = '<div style="background-image:url(data:,);height:40px"></div><p>Person ' + n + ' 26</p><button>Open Profile</button>' + (open ? '<p>Report Person</p>' : '');
};
document.body.addEventListener("keydown", (e) => {
  pressed.push(e.key);
  if (e.key === "ArrowUp") open = true;
  if (e.key === "ArrowDown") open = false;
  if (e.key === "ArrowRight" || e.key === "ArrowLeft") n++;
  draw();
});
draw();
</script></body></html>`;

const COPY = en.like;
const text = (key: string, values: Record<string, number>) =>
  Object.entries(values).reduce(
    (t, [k, v]) => t.replace(`{{${k}}}`, String(v)),
    key,
  );

const pressed = (tinder: Page) =>
  tinder.evaluate(() => (window as unknown as { pressed: string[] }).pressed);

/** `actions.like` in the panel's own copy and in the one Tinder's tab reads. */
const savedLikes = (page: Page) =>
  page.evaluate(async () => {
    interface Saved {
      actions?: { like?: string };
    }
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open("yovlo-secrets", 1);
      open.addEventListener("success", () => resolve(open.result));
      open.addEventListener("error", () => reject(open.error));
    });
    const own = await new Promise<Saved>((resolve, reject) => {
      const read = db.transaction("keys").objectStore("keys").get("settings");
      read.addEventListener("success", () => resolve(read.result as Saved));
      read.addEventListener("error", () => reject(read.error));
    });
    db.close();
    const { settings } = await chrome.storage.local.get<{ settings: Saved }>(
      "settings",
    );
    return [own.actions?.like, settings.actions?.like];
  });

test("likes only after the switch and the risk tick, and stops on Pause", async ({
  context,
  extensionId,
}) => {
  test.slow(); // the page is read every eight seconds
  await context.route(/^https:\/\/([\w-]+\.)?tinder\.com\//, (route) =>
    route.fulfill({ contentType: "text/html", body: STACK }),
  );
  const tinder = await context.newPage();
  await tinder.goto("https://tinder.com/app/recs");
  const page = await context.newPage();
  const errors = watchErrors(page);
  await page.setViewportSize({ width: 380, height: 760 });
  await page.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  await page.evaluate((data) => chrome.storage.local.set(data), {
    settings: {
      onboarded: true,
      disclosureAccepted: 1,
      adult: true,
      locale: "en",
    },
    uiLocale: "en",
  });
  await answerRegion(context, page, true);
  await page.reload();

  const toAutopilot = () => page.locator("[data-dock] button").first().click();
  await toAutopilot();
  const toggle = page.getByRole("switch", { name: COPY.title });
  await expect(toggle).not.toBeChecked();
  // Off: longer than one round, and Tinder gets no key at all.
  await tinder.waitForTimeout(10_000);
  expect(await pressed(tinder)).toEqual([]);

  // On takes a second tap, with the risk said out loud.
  await toggle.click();
  await expect(page.getByText(text(COPY.warn, { max: 25 }))).toBeVisible();
  await expectNoA11yViolations(page, "like for me, asking");
  await page.getByRole("checkbox", { name: en.mode.riskAck }).click();
  await page.getByRole("button", { name: en.mode.autoOn }).click();
  await expect(page.getByText(text(COPY.count, { n: 1, max: 25 }))).toBeVisible(
    {
      timeout: 30_000,
    },
  );
  expect(await pressed(tinder)).toEqual(["ArrowUp", "ArrowDown", "ArrowRight"]);
  await expectNoA11yViolations(page, "like for me, on");

  await page.getByRole("button", { name: en.common.back }).click();
  await expect(page.locator("[data-dock]")).toContainText(
    text(COPY.count, { n: 1, max: 25 }),
  );
  // Pause, with the minute between two likes already over: nothing more.
  await page.getByRole("button", { name: en.status.pause }).click();
  await page.evaluate(async () => {
    const { likeState } = await chrome.storage.local.get<{
      likeState: object;
    }>("likeState");
    await chrome.storage.local.set({ likeState: { ...likeState, likedAt: 0 } });
  });
  await tinder.waitForTimeout(12_000);
  expect(await pressed(tinder)).toHaveLength(3);

  // Off for good: in both saved copies, after a reload, and with Pause lifted.
  await toAutopilot();
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await page.getByRole("button", { name: en.common.back }).click();
  await page
    .getByRole("button", { name: en.status.resume, exact: true })
    .click();
  await page.reload();
  await toAutopilot();
  await expect(toggle).not.toBeChecked();
  expect(await savedLikes(page)).toEqual([undefined, undefined]);
  await tinder.waitForTimeout(12_000);
  expect(await pressed(tinder)).toHaveLength(3);
  expect(errors).toEqual([]);
});

test("is not offered where automatic actions are not", async ({
  context,
  extensionId,
}) => {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  await page.evaluate((data) => chrome.storage.local.set(data), {
    settings: {
      onboarded: true,
      disclosureAccepted: 1,
      adult: true,
      locale: "en",
    },
    uiLocale: "en",
  });
  await answerRegion(context, page, false);
  await page.reload();
  await page.locator("[data-dock] button").first().click();
  await expect(page.getByText(en.autopilot.regionTitle)).toBeVisible();
  await expect(page.getByRole("switch", { name: COPY.title })).toHaveCount(0);
});
