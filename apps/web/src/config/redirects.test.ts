import { AsyncLocalStorage } from "node:async_hooks";
import { describe, expect, it, vi } from "vitest";

// Next's testing helpers expect the global its server sets up.
vi.stubGlobal("AsyncLocalStorage", AsyncLocalStorage);
vi.stubEnv("SKIP_ENV_VALIDATION", "1");
const { getRedirectUrl, unstable_getResponseFromNextConfig } =
  await import("next/experimental/testing/server");
const { default: nextConfig } = await import("../../next.config");

const ORIGIN = "https://www.yovlo.co";

const visit = (path: string) =>
  unstable_getResponseFromNextConfig({ url: `${ORIGIN}${path}`, nextConfig });

describe("old Spanish links", () => {
  it.each([
    ["/es", "/"],
    ["/es/pricing", "/pricing"],
    ["/es/blog/bring-your-own-ai", "/blog/bring-your-own-ai"],
    ["/es/waitlist/unsubscribe?token=3f1c", "/waitlist/unsubscribe?token=3f1c"],
  ])("sends %s to %s for good", async (from, to) => {
    const response = await visit(from);
    expect(response.status).toBe(308);
    expect(getRedirectUrl(response)).toBe(`${ORIGIN}${to}`);
  });

  it.each(["/", "/ar", "/essentials", "/blog/es-guide"])(
    "leaves %s alone",
    async (path) => {
      expect(getRedirectUrl(await visit(path))).toBeNull();
    },
  );
});
