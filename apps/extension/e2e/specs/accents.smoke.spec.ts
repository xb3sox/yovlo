import { expect } from "@playwright/test";
import { createServer } from "node:http";

import ar from "../../../../packages/i18n/src/translations/ar/extension.json" with { type: "json" };
import en from "../../../../packages/i18n/src/translations/en/extension.json" with { type: "json" };
import { test } from "../fixtures/extension";
import { expectNoA11yViolations, watchErrors } from "../helpers/a11y";
import { savePanelOnly } from "../helpers/region";
import { openTinder } from "../helpers/tinder";

import type { Page } from "@playwright/test";
import type { AddressInfo } from "node:net";

/** The user picks an accent once; replies keep to it in every chat. */

const LEA = "614d3af97781dd0100876a90697fd15741aac4855a9ce68f";
const REPLY = "القهوة فكرة حلوة، عندك مكان مفضل؟";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

/** An AI on this computer that keeps what it was asked. */
const localAi = async () => {
  const asked: string[] = [];
  const server = createServer(async (request, response) => {
    let body = "";
    for await (const part of request) body += String(part);
    if (body) asked.push(body);
    response.setHeader("access-control-allow-origin", "*");
    response.setHeader("access-control-allow-headers", "*");
    response.setHeader("content-type", "application/json");
    response.end(
      JSON.stringify(
        request.url?.endsWith("/api/tags")
          ? { models: [{ name: "llama3.2:latest" }] }
          : { message: { content: REPLY } },
      ),
    );
  });
  await new Promise<void>((done) => server.listen(0, "localhost", done));
  return {
    asked,
    url: `http://localhost:${(server.address() as AddressInfo).port}`,
    close: () => server.close(),
  };
};

for (const [locale, copy] of [
  ["en", en],
  ["ar", ar],
] as const) {
  test(`the user's own accent wins (${locale})`, async ({
    context,
    extensionId,
  }, info) => {
    test.slow();
    const ai = await localAi();
    const tinder = await openTinder(context, [
      { id: LEA, name: "Lea", said: "ازيك عامل ايه دلوقتي؟ عايز قهوة" },
    ]);
    const page = await context.newPage();
    const errors = watchErrors(page);
    await page.setViewportSize({ width: 380, height: 900 });
    await page.goto(`chrome-extension://${extensionId}/sidepanel.html`);
    await page.evaluate((data) => chrome.storage.local.set(data), {
      settings: { locale, ollamaModel: "llama3.2" },
      uiLocale: locale,
    });
    await savePanelOnly(page, { ollamaUrl: ai.url });
    await page.reload();
    await page.getByRole("checkbox", { name: copy.onb.adult }).click();
    await button(page, copy.onb.start).click();
    await button(page, copy.disclosure.accept).click();
    await button(page, copy.onb.ai.skip).click();

    await button(page, copy.settings.title).click();
    await page.getByRole("button", { name: copy.style.title }).click();
    const nameOf = (type: "language" | "region", code: string) =>
      new Intl.DisplayNames([locale], { type, style: "short" }).of(code)!;
    const pick = async (from: string, option: string) => {
      await page.getByRole("combobox", { name: from }).click();
      await page.getByRole("option", { name: option, exact: true }).click();
    };
    const arabic = nameOf("language", "ar");
    await pick(copy.style.addLanguage, arabic);
    await pick(copy.style.addLanguage, nameOf("language", "en"));
    const accent = copy.style.accentOf.replace("{{language}}", arabic);
    await pick(accent, nameOf("region", "KW"));
    await expect(page.getByRole("combobox", { name: accent })).toContainText(
      nameOf("region", "KW"),
    );
    await expectNoA11yViolations(page, `chat style ${locale}`);
    await page.screenshot({
      path: info.outputPath("chat-style.png"),
      fullPage: true,
    });

    // The match writes Egyptian: the AI is still asked for Kuwaiti.
    await button(page, copy.common.back).click();
    await button(page, copy.common.back).click();
    await tinder.page.getByRole("link", { name: "Lea" }).click();
    await expect(
      page.getByRole("textbox", { name: copy.chat.suggested }),
    ).toHaveValue(REPLY, { timeout: 30_000 });
    const drafts = () => ai.asked.filter((body) => body.includes("Lea"));
    expect(drafts().at(-1)).toContain("spoken Arabic of Kuwait");

    // This chat only: the other accent, one tap away.
    const before = drafts().length;
    await button(page, copy.chat.adjust).click();
    await expect(
      page.getByRole("group", { name: accent }).getByRole("menuitemradio", {
        name: nameOf("region", "KW"),
      }),
    ).toBeChecked();
    await expectNoA11yViolations(page, `adjust ${locale}`);
    await page.screenshot({ path: info.outputPath("adjust.png") });
    await page
      .getByRole("menuitemradio", { name: nameOf("region", "EG"), exact: true })
      .click();
    await expect.poll(() => drafts().length).toBeGreaterThan(before);
    expect(drafts().at(-1)).toContain("spoken Arabic of Egypt");
    await expect(button(page, copy.chat.redo)).toBeVisible({ timeout: 20_000 });
    await expectNoA11yViolations(page, `chat accent ${locale}`);
    await page.screenshot({ path: info.outputPath("chat-accent.png") });
    const saved = await page.evaluate(() =>
      chrome.storage.local.get(["settings"]),
    );
    expect((saved.settings as { accents: string[] }).accents).toContain(
      "ar-KW",
    );
    ai.close();
    expect(errors).toEqual([]);
  });
}
