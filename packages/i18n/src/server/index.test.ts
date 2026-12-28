import { describe, expect, it, vi } from "vitest";

import { getLocaleFromCookies, getLocaleFromRequest } from ".";

const cookie = vi.hoisted(() => ({ value: "es" }));

vi.mock("next/headers", () => ({
  cookies: () => Promise.resolve({ get: () => cookie }),
}));

const request = (headers: Record<string, string>) =>
  new Request("https://yovlo.test", { headers });

/** Spanish was dropped, but browsers still hold the cookie and ask for it. */
describe("a language we no longer have", () => {
  it.each([
    [{ cookie: "locale=es" }, "en"],
    [{ cookie: "locale=es", "accept-language": "ar" }, "ar"],
    [{ "accept-language": "es-ES,es;q=0.9" }, "en"],
    [{ cookie: "locale=ar", "accept-language": "en" }, "ar"],
  ])("reads %j as %s", (headers, locale) => {
    expect(getLocaleFromRequest(request(headers))).toBe(locale);
  });

  it("ignores the old cookie on the server", async () => {
    expect(await getLocaleFromCookies()).toBeUndefined();
    cookie.value = "ar";
    expect(await getLocaleFromCookies()).toBe("ar");
  });
});
