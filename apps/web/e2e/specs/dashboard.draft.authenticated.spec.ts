import { expect, test } from "@playwright/test";

import { dismissPreviewConsent } from "../helpers/preview-consent";

test("settings asks before a link leaves unsaved text", async ({
  page,
  baseURL,
}, testInfo) => {
  test.skip(
    !baseURL || !["localhost", "127.0.0.1"].includes(new URL(baseURL).hostname),
    "Local synthetic user only",
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dashboard/settings");
  await dismissPreviewConsent(page);
  const nav = page.locator('[data-slot="sidebar-content"]');
  const home = nav.getByRole("link", { name: "Home", exact: true });
  const settings = nav.getByRole("link", { name: "Settings", exact: true });
  const name = page.locator("#user-edit-name");
  const arabic = page.getByRole("button", { name: "العربية", exact: true });
  const dialog = page.getByRole("dialog");
  await expect(arabic).toBeEnabled();
  const originalName = await name.inputValue();

  await name.fill("Temporary draft");
  await expect(arabic).toBeDisabled();
  await home.click();
  await expect(dialog.getByRole("alert")).toContainText(
    "Discard unsaved changes?",
  );
  await expect(
    dialog.getByRole("button", { name: "Keep editing" }),
  ).toBeFocused();
  await page.screenshot({
    animations: "disabled",
    path: testInfo.outputPath("discard-warning.png"),
  });
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(/\/dashboard\/settings$/);
  await expect(name).toHaveValue("Temporary draft");
  await home.click();
  await dialog.getByRole("button", { name: "Keep editing" }).click();
  await expect(name).toHaveValue("Temporary draft");

  // Nothing left to discard once the old name is typed back.
  await name.fill(originalName);
  await expect(arabic).toBeEnabled();
  await home.click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(dialog).toHaveCount(0);

  await settings.click();
  await name.fill("Temporary draft");
  await home.click();
  await dialog.getByRole("button", { name: "Discard", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await settings.click();
  await expect(name).toHaveValue(originalName);
  await expect(arabic).toBeEnabled();

  const email = page.locator("#user-edit-email");
  const originalEmail = await email.inputValue();
  await email.fill("fictional@example.invalid");
  await home.click();
  await expect(dialog.getByRole("alert")).toContainText(
    "Discard unsaved changes?",
  );
  await dialog.getByRole("button", { name: "Discard", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await settings.click();
  await expect(email).toHaveValue(originalEmail);
});

test("a refresh asks too while something is unsaved", async ({
  page,
  baseURL,
}) => {
  test.skip(
    !baseURL || !["localhost", "127.0.0.1"].includes(new URL(baseURL).hostname),
    "Local synthetic user only",
  );
  await page.goto("/dashboard/settings");
  await dismissPreviewConsent(page);
  const name = page.locator("#user-edit-name");
  await expect(
    page.getByRole("button", { name: "العربية", exact: true }),
  ).toBeEnabled();
  // Typed, not filled: browsers only ask after a real key press.
  await name.click();
  await page.keyboard.type("x");
  const question = page.waitForEvent("dialog");
  // The page reloads itself: in Firefox, page.reload() skips the question.
  const reload = page.evaluate(() => location.reload()).catch(() => undefined);
  const dialog = await question;
  expect(dialog.type()).toBe("beforeunload");
  await dialog.accept();
  await reload;
});

test("settings drafts are kept until an explicit discard", async ({
  page,
  baseURL,
}) => {
  test.skip(
    !baseURL || !["localhost", "127.0.0.1"].includes(new URL(baseURL).hostname),
    "Local synthetic user only",
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dashboard/settings");
  await dismissPreviewConsent(page);
  const billing = page
    .locator('[data-slot="sidebar-content"]')
    .getByRole("link", { name: "Billing", exact: true });
  const name = page.locator("#user-edit-name");
  const dialog = page.getByRole("dialog");
  await expect(
    page.getByRole("button", { name: "العربية", exact: true }),
  ).toBeEnabled();
  const original = await name.inputValue();
  await name.fill("Unsaved test name");
  await billing.click();
  await expect(page).toHaveURL(/\/dashboard\/settings$/);
  await expect(dialog.getByRole("alert")).toContainText(
    "Discard unsaved changes?",
  );
  await dialog.getByRole("button", { name: "Keep editing" }).click();
  await expect(name).toHaveValue("Unsaved test name");
  await billing.click();
  await expect(
    dialog.getByRole("button", { name: "Discard", exact: true }),
  ).toBeEnabled();
  await dialog.getByRole("button", { name: "Discard", exact: true }).click();
  await expect(page).toHaveURL(/\/settings\/billing$/);
  await page
    .getByRole("main")
    .getByRole("link", { name: "Pricing", exact: true })
    .click();
  await expect(page).toHaveURL(/\/pricing$/);
  await page.goBack();
  await page.goBack();
  await expect(name).toHaveValue(original);
});
