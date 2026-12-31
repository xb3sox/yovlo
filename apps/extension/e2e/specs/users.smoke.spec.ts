import { expect } from "@playwright/test";
import { createServer } from "node:http";

import ar from "../../../../packages/i18n/src/translations/ar/extension.json" with { type: "json" };
import en from "../../../../packages/i18n/src/translations/en/extension.json" with { type: "json" };
import { test } from "../fixtures/extension";
import { watchErrors } from "../helpers/a11y";
import { answerRegion, savePanelOnly } from "../helpers/region";
import { letTimePass, openTinder } from "../helpers/tinder";

import type { BrowserContext, Page } from "@playwright/test";
import type { AddressInfo } from "node:net";

/** Three people, each from install to the thing they came for. */

const ME = "614d3af97781dd0100876a90";
const LEA = `${ME}697fd15741aac4855a9ce68f`;
const NOA = `${ME}697fd15741aac4855a9ce690`;
const MIA = `${ME}697fd15741aac4855a9ce691`;

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

const openPanel = async (
  context: BrowserContext,
  extensionId: string,
  settings: Record<string, unknown>,
) => {
  const page = await context.newPage();
  const errors = watchErrors(page);
  await page.setViewportSize({ width: 380, height: 760 });
  await page.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  await page.evaluate((data) => chrome.storage.local.set(data), {
    settings,
    uiLocale: settings.locale,
  });
  return { page, errors };
};

const setUp = async (page: Page, copy: typeof en | typeof ar) => {
  await page.getByRole("checkbox", { name: copy.onb.adult }).click();
  await button(page, copy.onb.start).click();
  await button(page, copy.disclosure.accept).click();
};

/**
 * An AI on this computer that always says the same. For Autopilot it also
 * answers whether the message is about meeting up: no.
 */
const localAi = async (say: string) => {
  const server = createServer(async (request, response) => {
    let asked = "";
    for await (const part of request) asked += String(part);
    const content = asked.includes("accepts or arranges meeting")
      ? JSON.stringify({ message: say, meeting: "no" })
      : say;
    response.setHeader("access-control-allow-origin", "*");
    response.setHeader("access-control-allow-headers", "*");
    response.setHeader("content-type", "application/json");
    response.end(
      JSON.stringify(
        request.url?.endsWith("/api/tags")
          ? { models: [{ name: "llama3.2:latest" }] }
          : { message: { content } },
      ),
    );
  });
  await new Promise<void>((done) => server.listen(0, "localhost", done));
  return {
    url: `http://localhost:${(server.address() as AddressInfo).port}`,
    close: () => server.close(),
  };
};

test("Nora writes her own words, with no AI at all", async ({
  context,
  extensionId,
}) => {
  test.slow();
  const tinder = await openTinder(context, [
    { id: LEA, name: "Lea" },
    { id: NOA, name: "Noa", said: "Hi! How was your trip?" },
  ]);
  const { page, errors } = await openPanel(context, extensionId, {
    locale: "en",
  });
  await page.reload();
  await setUp(page, en);
  await button(page, en.onb.ai.skip).click();

  // Asking for a draft anyway: told what is missing, not about a permission.
  await page.locator(`[data-match="${LEA}"]`).click({ timeout: 20_000 });
  await button(page, en.chat.writeOpener).click();
  await expect(button(page, en.ai.connect)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(en.ai.err.permission)).toHaveCount(0);

  // Her own first message goes out only on Send, to Lea alone.
  const box = page.getByRole("textbox", { name: en.chat.yourMessage });
  await box.fill("Beach or mountains?");
  expect(await tinder.sentTo(LEA)).toEqual([]);
  await button(page, en.chat.send).click();
  await expect
    .poll(() => tinder.sentTo(LEA), { timeout: 20_000 })
    .toEqual(["Beach or mountains?"]);

  // Paused: her words wait. Resumed: they go.
  await button(page, en.common.back).click();
  await button(page, en.status.pause).click();
  await page.locator(`[data-match="${NOA}"]`).click();
  await box.fill("Great, thanks!");
  await expect(button(page, en.chat.send)).toHaveCount(0);
  await tinder.page.waitForTimeout(4000);
  expect(await tinder.sentTo(NOA)).toEqual([]);
  await button(page, en.chat.resumeSend).click();
  await expect(box).toHaveValue("Great, thanks!");
  await button(page, en.chat.send).click();
  await expect
    .poll(() => tinder.sentTo(NOA), { timeout: 20_000 })
    .toEqual(["Great, thanks!"]);
  expect(await tinder.sentTo(LEA)).toHaveLength(1);
  expect(errors).toEqual([]);
});

test("Omar answers in Arabic, is warned of a scam, and deletes it all", async ({
  context,
  extensionId,
}) => {
  test.slow();
  const reply = "القهوة فكرة حلوة، عندك مكان مفضل؟";
  const ai = await localAi(reply);
  const tinder = await openTinder(context, [
    { id: LEA, name: "Lea", said: "كان الأسبوع هادئ، مع قهوة كثيرة" },
    { id: MIA, name: "Mia", said: "أحتاج تحويل فلوس اليوم" },
  ]);
  const { page, errors } = await openPanel(context, extensionId, {
    locale: "ar",
    ollamaModel: "llama3.2",
  });
  await answerRegion(context, page, false);
  await savePanelOnly(page, { ollamaUrl: ai.url });
  await page.reload();
  await setUp(page, ar);
  await button(page, ar.onb.ai.skip).click();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");

  await page.locator(`[data-match="${LEA}"]`).click({ timeout: 20_000 });
  const box = page.getByRole("textbox", { name: ar.chat.suggested });
  await expect(box).toHaveValue(reply, { timeout: 30_000 });
  await button(page, ar.chat.send).click();
  await expect
    .poll(() => tinder.sentTo(LEA), { timeout: 20_000 })
    .toEqual([reply]);
  await button(page, ar.common.back).click();

  // Someone asks for money: a warning, and no draft of its own.
  await tinder.page.getByRole("link", { name: "Mia" }).click();
  await expect(page.getByText(ar.chat.scamTip)).toBeVisible({
    timeout: 20_000,
  });
  expect(await tinder.sentTo(MIA)).toEqual([]);

  // Where he lives nothing runs by itself.
  await button(page, ar.common.back).click();
  await page.locator("[data-dock] button").first().click();
  await expect(page.getByText(ar.autopilot.regionTitle)).toBeVisible();
  await expect(page.getByRole("switch", { name: ar.like.title })).toHaveCount(
    0,
  );
  await button(page, ar.common.back).click();

  // Delete all data: back to the very first screen, with no chat kept.
  await button(page, ar.settings.title).click();
  await button(page, ar.settings.privacy).click();
  await button(page, ar.settings.wipe).click();
  await expect(page.getByText(ar.settings.wipeWarnLocal)).toBeVisible();
  await button(page, ar.settings.wipe).click();
  await expect(page.getByRole("checkbox", { name: ar.onb.adult })).toBeVisible({
    timeout: 20_000,
  });
  const kept = await page.evaluate(async () =>
    JSON.stringify(await chrome.storage.local.get(null)),
  );
  expect(kept).not.toContain("Lea");
  expect(kept).not.toContain(reply);
  ai.close();
  expect(errors).toEqual([]);
});

test("Sam lets Autopilot like and reply, within limits", async ({
  context,
  extensionId,
}) => {
  test.setTimeout(300_000); // Autopilot is slow on purpose
  const opener = "Your dog looks like the boss. True?";
  const ai = await localAi(opener);
  const tinder = await openTinder(
    context,
    [
      { id: LEA, name: "Lea" },
      { id: MIA, name: "Mia", said: "Can you send me money today?" },
    ],
    ["Smoking: Smoker", "Loves dogs", "Loves cats", "Loves tea"],
  );
  const { page, errors } = await openPanel(context, extensionId, {
    locale: "en",
    ollamaModel: "llama3.2",
  });
  await answerRegion(context, page, true);
  await savePanelOnly(page, { ollamaUrl: ai.url });
  await page.reload();
  await setUp(page, en);
  await button(page, en.onb.ai.skip).click();

  // Smokers are a deal-breaker for drafts only: likes go to everyone. Two a
  // day, one a minute.
  await button(page, en.settings.title).click();
  await page
    .getByRole("button", { name: new RegExp(`^${en.prefs.boundaries}`) })
    .click();
  await page.getByRole("button", { name: en.prefs.dealBreaker.smoker }).click();
  await button(page, en.common.back).click();
  await button(page, en.common.back).click();
  const toAutopilot = () => page.locator("[data-dock] button").first().click();
  const turnOn = async (name: string, isFirst = false) => {
    await page.getByRole("switch", { name }).click();
    // The risk is ticked once; the question itself comes every time.
    if (isFirst)
      await page.getByRole("checkbox", { name: en.mode.riskAck }).click();
    await button(page, en.mode.autoOn).click();
    // Saved in two places first: seconds on a busy computer.
    await expect(page.getByRole("switch", { name })).toBeChecked({
      timeout: 20_000,
    });
  };
  await toAutopilot();
  const perDay = page.getByRole("textbox", { name: en.like.perDay });
  await perDay.fill("2");
  await perDay.press("Enter");
  await page
    .getByRole("radiogroup", { name: en.like.perMinute })
    .getByRole("radio", { name: "1", exact: true })
    .click();
  await turnOn(en.like.title, true);
  await tinder.page.bringToFront();
  await expect.poll(tinder.swiped, { timeout: 60_000 }).toEqual([[0, "like"]]);
  // Saved a moment after the card moves; time passes only after that.
  const counted = () =>
    page.evaluate(async () => {
      const { likeState } = await chrome.storage.local.get<{
        likeState?: { likes?: number };
      }>("likeState");
      return likeState?.likes;
    });
  await expect.poll(counted).toBe(1);
  await letTimePass(page, 61_000);
  await expect.poll(tinder.swiped, { timeout: 40_000 }).toHaveLength(2);
  await expect.poll(counted).toBe(2);
  // The limit holds, however long ago the last like was.
  await letTimePass(page, 61_000);
  await tinder.page.waitForTimeout(12_000);
  expect(await tinder.swiped()).toHaveLength(2);

  // Replies too. Lea's draft is from before: it still waits for Send. Her
  // chat, new and empty, is no reason to stop.
  await turnOn(en.autopilot.send);
  const alarm = () =>
    page.evaluate(
      async () =>
        (await chrome.storage.local.get("tinderChanged")).tinderChanged ?? null,
    );
  await tinder.page.bringToFront();
  await tinder.page.getByRole("link", { name: "Lea" }).click();
  await tinder.page.waitForTimeout(25_000);
  expect(await tinder.sentTo(LEA)).toEqual([]);
  expect(await alarm()).toBeNull();

  // Eva matches now: one first message goes out by itself.
  await tinder.match({ id: NOA, name: "Eva" });
  await tinder.page.getByRole("link", { name: "Eva" }).click();
  await expect
    .poll(() => tinder.sentTo(NOA), { timeout: 60_000 })
    .toEqual([opener]);
  // Mia asks for money: nothing goes to her.
  await tinder.page.getByRole("link", { name: "Mia" }).click();
  await tinder.page.waitForTimeout(25_000);
  expect(await tinder.sentTo(MIA)).toEqual([]);

  // Pause ends it: Eva answers, and nothing more goes out.
  await page.evaluate(() =>
    chrome.storage.local.set({ automation: { paused: true } }),
  );
  await letTimePass(page, 11 * 60_000);
  await tinder.page.getByRole("link", { name: "Eva" }).click();
  await tinder.reply(NOA, "Haha yes, he runs the house");
  await tinder.page.waitForTimeout(25_000);
  expect(await tinder.sentTo(NOA)).toEqual([opener]);
  expect(await alarm()).toBeNull();
  ai.close();
  expect(errors).toEqual([]);
});
