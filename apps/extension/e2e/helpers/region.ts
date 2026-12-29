import { expect } from "@playwright/test";

import type { BrowserContext, Page } from "@playwright/test";

/**
 * The site's answer to "may automatic actions run here?", for this browser.
 * The test server sees no country, so on its own it always answers no.
 */
export const answerRegion = async (
  context: BrowserContext,
  page: Page,
  allowed: boolean,
) => {
  // The background's own first check may still be on its way: let it land, or
  // it would overwrite this answer. Its time is saved last.
  await expect
    .poll(
      () =>
        page.evaluate(async () =>
          Object.keys(await chrome.storage.local.get("flagsCheckedAt")),
        ),
      { timeout: 20_000, message: "the background's first check landed" },
    )
    .toEqual(["flagsCheckedAt"]);
  // An idle worker sleeps, and evaluate would wait for its next alarm.
  await page.evaluate(() =>
    chrome.runtime.sendMessage({ type: "wake" }).catch(() => undefined),
  );
  const worker = context.serviceWorkers().at(-1);
  // Every later check in the background gets this answer too.
  await worker?.evaluate((isAllowed) => {
    const answer = {
      "yovlo-automation": isAllowed,
      "yovlo-automation-region": isAllowed,
      "yovlo-photo-openers": true,
    };
    const original = globalThis.fetch;
    globalThis.fetch = (input, init) =>
      (input instanceof Request ? input.url : input.toString()).endsWith(
        "/api/yovlo/flags",
      )
        ? Promise.resolve(Response.json(answer))
        : original(input, init);
  }, allowed);
  await page.evaluate(
    (isAllowed) =>
      chrome.storage.local.set({
        autoRegion: { allowed: isAllowed, at: Date.now() },
        killSwitches: { automation: isAllowed, photos: true },
      }),
    allowed,
  );
};

const REPLIES_ON_AUTO = {
  swipe: "off",
  chat: "auto",
  followUp: "auto",
  askOut: "ask",
};

/** Settings only the panel may change, in both copies (`lib/secrets.ts`). */
export const savePanelOnly = (page: Page, patch: Record<string, unknown>) =>
  page.evaluate(async (changes) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open("yovlo-secrets", 1);
      open.addEventListener("upgradeneeded", () =>
        open.result.createObjectStore("keys"),
      );
      open.addEventListener("success", () => resolve(open.result));
      open.addEventListener("error", () => reject(open.error));
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("keys", "readwrite");
      const keys = tx.objectStore("keys");
      const saved = keys.get("settings");
      saved.addEventListener("success", () =>
        keys.put(
          { ...(saved.result as object | undefined), ...changes },
          "settings",
        ),
      );
      tx.addEventListener("complete", () => resolve());
      tx.addEventListener("error", () => reject(tx.error));
    });
    db.close();
    const { settings } = await chrome.storage.local.get("settings");
    await chrome.storage.local.set({
      settings: { ...(settings as object | undefined), ...changes },
    });
  }, patch);

/** Replies on Auto where that is allowed. */
export const saveRepliesOnAuto = async (
  context: BrowserContext,
  page: Page,
) => {
  await answerRegion(context, page, true);
  await savePanelOnly(page, { actions: REPLIES_ON_AUTO });
};
