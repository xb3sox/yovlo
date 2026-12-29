import { describe, expect, it } from "vitest";

import { disallowedPaths } from "./crawl";

describe("disallowedPaths", () => {
  it("blocks the demo routes bare and under every locale", () => {
    const paths = disallowedPaths(["en", "ar"]);
    for (const path of ["/waitlist", "/dashboard"]) {
      expect(paths).toContain(path);
      expect(paths).toContain(`/en${path}`);
      expect(paths).toContain(`/ar${path}`);
    }
  });

  it("keeps public YOVLO pages crawlable", () => {
    const paths = disallowedPaths(["en", "ar"]);
    for (const path of [
      "/",
      "/pricing",
      "/contact",
      "/ar/pricing",
      "/blog",
      "/ar/blog",
    ])
      expect(paths).not.toContain(path);
  });
});
