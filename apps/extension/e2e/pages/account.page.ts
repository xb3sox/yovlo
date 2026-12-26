import { type Page } from "@playwright/test";

import en from "../../../../packages/i18n/src/translations/en/extension.json" with { type: "json" };
import { e2eUser } from "../constants";

/** Settings → Account in the side panel, past first run. */
export class AccountPage {
  constructor(
    private readonly page: Page,
    private readonly extensionId: string,
  ) {}

  async open() {
    await this.page.goto(
      `chrome-extension://${this.extensionId}/sidepanel.html`,
    );
    await this.page.evaluate((data) => chrome.storage.local.set(data), {
      settings: { onboarded: true, disclosureAccepted: 1, locale: "en" },
      uiLocale: "en",
    });
    await this.reload();
  }

  async reload() {
    await this.page.reload();
    await this.page.getByRole("button", { name: en.settings.title }).click();
    await this.page.locator('[data-page="account"]').click();
  }

  signInLink() {
    return this.page.getByRole("link", { name: en.account.signIn });
  }

  signOutButton() {
    return this.page.getByRole("button", { name: en.account.signOut });
  }

  email() {
    return this.page.getByText(e2eUser.email);
  }
}
