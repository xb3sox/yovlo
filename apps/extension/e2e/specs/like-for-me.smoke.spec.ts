import { expect } from "@playwright/test";

import en from "../../../../packages/i18n/src/translations/en/extension.json" with { type: "json" };
import { test } from "../fixtures/extension";
import { expectNoA11yViolations, watchErrors } from "../helpers/a11y";
import { answerRegion } from "../helpers/region";

import type { BrowserContext, Page } from "@playwright/test";

/**
 * A made-up swipe stack at Tinder's address, with Tinder's own shortcuts.
 * Every third person smokes: 0, 3, 6...
 */
const STACK = `<!doctype html><html><head><meta charset="utf-8"></head><body>
<main></main><script>
window.pressed = [];
window.swiped = [];
let n = 0, open = false;
const main = document.querySelector("main");
const profile = () => ["Essentials", "3 kilometers away", "Smoking", n % 3 ? "Non-smoker" : "Smoker", "Interests", "Coffee", "Report Person"]
  .map((line) => "<p>" + line + "</p>").join("");
const draw = () => {
  main.innerHTML = '<div style="background-image:url(data:,);height:40px"></div><p>Person ' + n + ' 26</p><button>Open Profile</button>' + (open ? profile() : '');
};
document.body.addEventListener("keydown", (e) => {
  pressed.push(e.key);
  if (e.key === "ArrowUp") open = true;
  if (e.key === "ArrowDown") open = false;
  if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
    swiped.push({ n, isLike: e.key === "ArrowRight", at: Date.now() });
    n++;
    open = false;
  }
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

interface Stack {
  pressed: string[];
  swiped: { n: number; isLike: boolean; at: number }[];
}
const pressed = (tinder: Page) =>
  tinder.evaluate(() => (window as unknown as Stack).pressed);
const swiped = (tinder: Page) =>
  tinder.evaluate(() => (window as unknown as Stack).swiped);

/** Tinder's stack, and the panel on its Autopilot page. */
const start = async (
  context: BrowserContext,
  extensionId: string,
  isAllowed = true,
) => {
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
  await answerRegion(context, page, isAllowed);
  await page.reload();
  const toAutopilot = () => page.locator("[data-dock] button").first().click();
  await toAutopilot();
  return { tinder, page, errors, toAutopilot };
};
const pickOf = (page: Page, group: string, name: string) =>
  page
    .getByRole("radiogroup", { name: group })
    .getByRole("radio", { name, exact: true });
/** The first yes, with the risk tick. */
const turnOn = async (page: Page) => {
  await page.getByRole("switch", { name: COPY.title }).click();
  await page.getByRole("checkbox", { name: en.mode.riskAck }).click();
  await page.getByRole("button", { name: en.mode.autoOn }).click();
};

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
  test.slow(); // Tinder must stay left alone for ten seconds first
  const { tinder, page, errors, toAutopilot } = await start(
    context,
    extensionId,
  );
  const toggle = page.getByRole("switch", { name: COPY.title });
  await expect(toggle).not.toBeChecked();
  // Off: many rounds, and Tinder gets no key at all.
  await tinder.waitForTimeout(12_000);
  expect(await pressed(tinder)).toEqual([]);

  // The slowest pace: one like, then a minute for the rest of this test.
  await pickOf(page, COPY.perMinute, "1").click();
  // On takes a second tap, with the risk said out loud.
  await toggle.click();
  await expect(
    page.getByText(text(COPY.warn, { max: 25, pace: 1 })),
  ).toBeVisible();
  await expectNoA11yViolations(page, "like for me, asking");
  await page.getByRole("checkbox", { name: en.mode.riskAck }).click();
  await page.getByRole("button", { name: en.mode.autoOn }).click();
  await expect(page.getByText(text(COPY.count, { n: 1, max: 25 }))).toBeVisible(
    { timeout: 60_000 },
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
    await chrome.storage.local.set({
      likeState: { ...likeState, swipedAt: 0 },
    });
  });
  await tinder.waitForTimeout(5000);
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
  await tinder.waitForTimeout(5000);
  expect(await pressed(tinder)).toHaveLength(3);
  expect(errors).toEqual([]);
});

test("learns a clear no from the user's own swipes, and keeps the pace", async ({
  context,
  extensionId,
}) => {
  test.slow(); // Tinder must stay left alone for ten seconds first
  const { tinder, page, errors } = await start(context, extensionId);
  const learned = (n: number) =>
    page.getByText(text(COPY.learning, { n, all: 20 }));
  // Everyone: a swipe by hand teaches nothing.
  await tinder.bringToFront();
  await tinder.keyboard.press("ArrowUp");
  await tinder.keyboard.press("ArrowRight");
  await page.bringToFront();
  await pickOf(page, COPY.who, COPY.myType).click();
  await expect(learned(0)).toBeVisible();
  await expectNoA11yViolations(page, "like for me, my type");

  // By hand: every smoker is a pass, everyone else a like.
  await tinder.bringToFront();
  for (let n = 1; n <= 27; n++) {
    await tinder.keyboard.press("ArrowUp");
    await tinder.keyboard.press(n % 3 ? "ArrowRight" : "ArrowLeft");
  }
  await page.bringToFront();
  await expect(
    page.getByText(
      COPY.learned
        .replace("{{n}}", "27")
        .replace("{{why}}", COPY.trait.replace("{{trait}}", "Smoking: Smoker")),
    ),
  ).toBeVisible();
  // One pattern for all that is stored: no name, no age, no photo.
  const stored = await page.evaluate(async () =>
    JSON.stringify(await chrome.storage.local.get("taste")),
  );
  expect(stored).not.toMatch(/Person|26/);

  await turnOn(page);
  await tinder.bringToFront();
  // 28 and 29 are liked, 30 smokes, 31 is liked.
  await expect
    .poll(async () => (await swiped(tinder)).length, { timeout: 100_000 })
    .toBeGreaterThanOrEqual(32);
  const own = (await swiped(tinder)).slice(28, 32);
  expect(own.map(({ n, isLike }) => [n, isLike])).toEqual([
    [28, true],
    [29, true],
    [30, false],
    [31, true],
  ]);
  // Five a minute at most: twelve seconds from the start of one swipe to the
  // next. The keys come as fast as each profile loads, so all three together.
  expect(own[3]!.at - own[0]!.at).toBeGreaterThan(30_000);
  await page.bringToFront();
  await expect(
    page.getByText(
      COPY.skipped.replace(
        "{{why}}",
        `${COPY.trait.replace("{{trait}}", "Smoking: Smoker")} 1`,
      ),
    ),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test("is not offered where automatic actions are not", async ({
  context,
  extensionId,
}) => {
  const { page } = await start(context, extensionId, false);
  await expect(page.getByText(en.autopilot.regionTitle)).toBeVisible();
  await expect(page.getByRole("switch", { name: COPY.title })).toHaveCount(0);
});
