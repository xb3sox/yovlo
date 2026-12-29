import { expect } from "@playwright/test";

import en from "../../../../packages/i18n/src/translations/en/extension.json" with { type: "json" };
import { test } from "../fixtures/extension";

// The panel stays open beside the site: signing in there must show here
// without closing it. No real account: the server's answers are made up.

const USER = {
  id: "user-1",
  name: "Sam",
  email: "sam@example.com",
  emailVerified: true,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

test("signing in and out on the site shows in the open panel", async ({
  context,
  extensionId,
  baseURL,
}) => {
  let isSignedIn = false;
  await context.route("**/api/auth/get-session", (route) =>
    route.fulfill({
      json: isSignedIn
        ? {
            user: USER,
            session: {
              id: "s",
              userId: USER.id,
              token: "t",
              expiresAt: "2099-01-01T00:00:00.000Z",
            },
          }
        : null,
    }),
  );
  await context.route(`${baseURL}/auth/**`, (route) =>
    route.fulfill({ contentType: "text/html", body: "<title>site</title>" }),
  );
  const panel = await context.newPage();
  await panel.setViewportSize({ width: 380, height: 760 });
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  await panel.evaluate((data) => chrome.storage.local.set(data), {
    uiLocale: "en",
    settings: { onboarded: true, disclosureAccepted: 1, locale: "en" },
  });
  await panel.reload();
  await panel.getByRole("button", { name: en.settings.title }).click();
  const account = panel.locator('[data-page="account"]');
  await expect(account).toContainText(en.account.signIn);

  const site = await context.newPage();
  await site.goto(`${baseURL}/auth/login`);
  isSignedIn = true;
  // The site moves on without loading a new page.
  await site.evaluate(() => history.pushState({}, "", "/auth/done"));
  await expect(account).not.toContainText(en.account.signIn);

  isSignedIn = false;
  await site.reload();
  await expect(account).toContainText(en.account.signIn);
});
