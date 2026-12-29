import { expect } from "@playwright/test";

import { test } from "../fixtures/extension";
import { expectNoA11yViolations } from "../helpers/a11y";
import { savePanelOnly } from "../helpers/region";

// The browser's own AI writes English and never Arabic: the Arabic chat says
// so and leads to another AI.

const person = (matchId: string, name: string, words: string) => ({
  matchId,
  name,
  messages: [{ role: "them", content: words }],
  updatedAt: Date.now() - 60_000,
});

for (const locale of ["en", "ar"] as const)
  test(`an Arabic chat asks for another AI (${locale})`, async ({
    context,
    extensionId,
  }, testInfo) => {
    await context.addInitScript(() => {
      Object.defineProperty(globalThis, "LanguageModel", {
        value: {
          availability: async () => "available",
          create: async () => ({
            prompt: async () => '{"options":["that sounds great, where to?"]}',
            destroy: () => undefined,
          }),
        },
      });
    });
    const page = await context.newPage();
    await page.setViewportSize({ width: 380, height: 760 });
    await page.goto(`chrome-extension://${extensionId}/sidepanel.html`);
    await page.evaluate((data) => chrome.storage.local.set(data), {
      uiLocale: locale,
      settings: {
        onboarded: true,
        disclosureAccepted: 1,
        locale,
        aiProvider: "builtin",
      },
      conversations: [
        person("m-ar", "Noura", "هلا والله، شلونك اليوم؟"),
        person("m-en", "Lea", "Off to the beach tomorrow, you?"),
      ],
    });
    // The panel's own first save may have put this back to Auto, which also
    // looks for Ollama: seconds longer than this test waits.
    await savePanelOnly(page, { aiProvider: "builtin" });
    await page.reload();

    await page.locator('[data-match="m-ar"]').click();
    const reason = page.getByText(
      locale === "en"
        ? "This browser's AI writes poor Arabic."
        : "ذكاء هذا المتصفح ضعيف في العربية.",
    );
    await expect(reason).toHaveCount(1);
    await expect(reason).toBeVisible();
    await expectNoA11yViolations(page, `Arabic chat (${locale})`);
    await page.screenshot({ path: testInfo.outputPath("arabic-chat.png") });

    await page
      .getByRole("button", { name: locale === "en" ? "Back" : "رجوع" })
      .click();
    await page.locator('[data-match="m-en"]').click();
    await expect(page.getByRole("textbox")).toHaveValue(
      "that sounds great, where to?",
    );
    await expect(reason).toHaveCount(0);
  });
