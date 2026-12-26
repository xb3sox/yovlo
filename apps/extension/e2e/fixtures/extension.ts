import { test as base, chromium, type BrowserContext } from "@playwright/test";
import { readFileSync } from "node:fs";

import { extensionBuildPath } from "../constants";

interface ExtensionFixtures {
  context: BrowserContext;
  extensionId: string;
}

interface StorageState {
  cookies?: Parameters<BrowserContext["addCookies"]>[0];
  origins?: {
    origin: string;
    localStorage: { name: string; value: string }[];
  }[];
}

const applyStorageState = async (
  context: BrowserContext,
  storageState: string | StorageState | undefined,
) => {
  if (!storageState) {
    return;
  }

  const state =
    typeof storageState === "string"
      ? (JSON.parse(readFileSync(storageState, "utf8")) as StorageState)
      : storageState;

  if (state.cookies?.length) {
    await context.addCookies(state.cookies);
  }

  if (state.origins?.length) {
    for (const origin of state.origins) {
      const page = await context.newPage();
      await page.goto(origin.origin);
      await page.evaluate((items) => {
        for (const item of items) {
          localStorage.setItem(item.name, item.value);
        }
      }, origin.localStorage);
      await page.close();
    }
  }
};

export const test = base.extend<ExtensionFixtures>({
  context: async ({ storageState }, use) => {
    const context = await chromium.launchPersistentContext("", {
      channel: "chromium",
      headless: process.env.E2E_HEADLESS === "1",
      args: [
        `--disable-extensions-except=${extensionBuildPath}`,
        `--load-extension=${extensionBuildPath}`,
        // A tab the extension opens can load before `context.route` sees it:
        // Tinder's address must not lead to the real site from any test.
        "--host-resolver-rules=MAP tinder.com ~NOTFOUND, MAP *.tinder.com ~NOTFOUND",
        ...(process.env.CI ? ["--no-sandbox"] : []),
      ],
    });

    await applyStorageState(context, storageState);

    await use(context);
    await context.close();
  },
  extensionId: async ({ context }, use) => {
    let [serviceWorker] = context.serviceWorkers();

    if (!serviceWorker) {
      serviceWorker = await context.waitForEvent("serviceworker", {
        timeout: 15_000,
      });
    }

    const [, , extensionId] = serviceWorker.url().split("/");

    if (!extensionId) {
      throw new Error("Could not resolve extension id from service worker URL");
    }

    await use(extensionId);
  },
});
