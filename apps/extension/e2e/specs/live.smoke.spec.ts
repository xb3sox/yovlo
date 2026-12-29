import { expect } from "@playwright/test";

import { test } from "../fixtures/extension";
import { openTinder } from "../helpers/tinder";

const LEA = "a".repeat(24);
const NOA = "b".repeat(24);

test("a new message in Tinder shows in an opened chat by itself", async ({
  context,
  extensionId,
}) => {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  await page.evaluate((data) => chrome.storage.local.set(data), {
    settings: {
      onboarded: true,
      adult: true,
      disclosureAccepted: 1,
      locale: "en",
    },
    conversations: [
      { id: LEA, name: "Lea", said: "I love jazz" },
      { id: NOA, name: "Noa", said: "Hi there" },
    ].map(({ id, name, said }) => ({
      matchId: id,
      name,
      messages: [{ role: "them", content: said }],
      updatedAt: Date.now(),
    })),
  });
  await page.reload();
  const tinder = await openTinder(context, [
    { id: LEA, name: "Lea", said: "I love jazz" },
    { id: NOA, name: "Noa", said: "Hi there" },
  ]);
  const row = page.locator(`[data-match="${LEA}"]`);
  await expect(row).toContainText("I love jazz");

  // Tinder is on its swipe page: nobody opens Lea's chat.
  await tinder.reply(LEA, "Are you around tonight?");
  await expect(row).toContainText("Are you around tonight?", {
    timeout: 8000,
  });

  // Two more while the chat is open here: the last one shows.
  await row.click();
  await expect(tinder.page).toHaveURL(new RegExp(`${LEA}$`));
  await tinder.reply(LEA, "Or tomorrow?");
  await tinder.reply(LEA, "Tell me!");
  await expect(page.getByText("Tell me!")).toBeVisible({ timeout: 8000 });
  await expect
    .poll(() =>
      page.evaluate(async (id) => {
        const { conversations = [] } = await chrome.storage.local.get<{
          conversations?: {
            matchId: string;
            messages: { content: string }[];
          }[];
        }>("conversations");
        return conversations
          .find((c) => c.matchId === id)
          ?.messages.map((m) => m.content);
      }, LEA),
    )
    .toEqual([
      "I love jazz",
      "Are you around tonight?",
      "Or tomorrow?",
      "Tell me!",
    ]);
});
