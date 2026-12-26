import { expect } from "@playwright/test";

import { e2eUser } from "../constants";
import { test } from "../fixtures/extension";
import { AccountPage } from "../pages/account.page";
import { LoginPage } from "../pages/login.page";

test.describe.configure({ mode: "serial" });

test("user can sign in from the side panel via the web app", async ({
  context,
  extensionId,
}) => {
  test.slow(); // a dev server compiles the dashboard on first visit
  const account = new AccountPage(await context.newPage(), extensionId);

  await account.open();
  await expect(account.signInLink()).toBeVisible();

  const loginPagePromise = context.waitForEvent("page");
  await account.signInLink().click();

  const loginPage = await loginPagePromise;
  const login = new LoginPage(loginPage);

  await login.waitForReady();
  await login.signIn(e2eUser.email, e2eUser.password);
  await login.waitForDashboard();
  await loginPage.close();

  await account.reload();
  await expect(account.email()).toBeVisible({ timeout: 15_000 });
});
