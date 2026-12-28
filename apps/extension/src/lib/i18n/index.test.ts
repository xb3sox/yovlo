import { beforeEach, describe, expect, it, vi } from "vitest";
import { browser } from "wxt/browser";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { storage } from "wxt/utils/storage";

import { getLocale } from "./index";

describe("the panel's language", () => {
  beforeEach(() => {
    fakeBrowser.reset();
    vi.spyOn(browser.i18n, "getUILanguage").mockReturnValue("en-US");
  });

  it.each([
    ["es", "en"],
    ["ar", "ar"],
    ["en", "en"],
  ])("a saved %s opens in %s", async (saved, shown) => {
    await storage.setItem("local:uiLocale", saved);
    expect(await getLocale()).toBe(shown);
  });

  it("a choice saved before this key existed still counts", async () => {
    await storage.setItem("local:settings", { locale: "es" });
    expect(await getLocale()).toBe("en");
    await storage.setItem("local:settings", { locale: "ar" });
    expect(await getLocale()).toBe("ar");
  });

  it.each([
    ["ar-SA", "ar"],
    ["es-MX", "en"],
    ["", "en"],
  ])("a browser in %s starts in %s", async (browserLanguage, shown) => {
    vi.spyOn(browser.i18n, "getUILanguage").mockReturnValue(browserLanguage);
    expect(await getLocale()).toBe(shown);
  });
});
