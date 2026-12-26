import { expect } from "@playwright/test";

import { test } from "../fixtures/extension";
import { AccountPage } from "../pages/account.page";

test("Settings shows who is signed in", async ({ context, extensionId }) => {
  const account = new AccountPage(await context.newPage(), extensionId);

  await account.open();
  await expect(account.email()).toBeVisible({ timeout: 15_000 });
  await expect(account.signOutButton()).toBeVisible();
});
