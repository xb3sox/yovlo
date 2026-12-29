import { describe, expect, it, vi } from "vitest";

import { generateMetadata as post } from "./[locale]/(marketing)/blog/[slug]/page";
import { generateMetadata as blog } from "./[locale]/(marketing)/blog/page";
import { generateMetadata as contact } from "./[locale]/(marketing)/contact/page";
import { generateMetadata as legal } from "./[locale]/(marketing)/legal/[slug]/page";
import { generateMetadata as home } from "./[locale]/(marketing)/page";
import { generateMetadata as pricing } from "./[locale]/(marketing)/pricing/page";
import { generateMetadata as safety } from "./[locale]/(marketing)/safety/page";
import { generateMetadata as welcome } from "./[locale]/(marketing)/welcome/page";
import { generateMetadata as notFound } from "./global-not-found";
import sitemap from "./sitemap";

// Nothing here reads the database or a key.
vi.hoisted(() => vi.stubEnv("SKIP_ENV_VALIDATION", "1"));
const pathname = vi.hoisted(() => vi.fn<() => string>());

vi.mock("~/config/app", () => ({
  appConfig: { name: "YOVLO", url: "https://yovlo.test", locale: "en" },
}));
const item = vi.hoisted(() => (slug: string) => ({
  slug,
  title: slug,
  description: slug,
  lastModifiedAt: "2026-01-01",
  tags: [],
}));

vi.mock("@workspace/cms", () => {
  return {
    CollectionType: { LEGAL: "legal", BLOG: "blog" },
    ContentStatus: { PUBLISHED: "published" },
    ContentTag: {},
    getContentItems: ({ collection }: { collection: string }) => ({
      items: [
        item(collection === "blog" ? "bring-your-own-ai" : "privacy-policy"),
      ],
    }),
    getContentItemBySlug: ({ slug }: { slug: string }) => item(slug),
  };
});
vi.mock("next/root-params", () => ({ locale: async () => "en" }));
// The 404 page's markup is not under test, and its fonts need Next's compiler.
vi.mock("~/modules/common/layout/base", () => ({ BaseLayout: () => null }));
vi.mock("~/lib/providers/providers", () => ({ Providers: () => null }));
vi.mock("~/assets/styles/globals.css", () => ({}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-pathname": pathname() }),
}));

const SLUG = "bring-your-own-ai";
const PAGES = [
  ["/", home, {}],
  ["/pricing", pricing, {}],
  ["/contact", contact, {}],
  ["/safety", safety, {}],
  ["/blog", blog, {}],
  [`/blog/${SLUG}`, post, { slug: SLUG }],
  ["/legal/privacy-policy", legal, { slug: "privacy-policy" }],
] as const;

describe.each(["en", "ar"])("page metadata (%s)", (locale) => {
  it.each(PAGES)(
    "%s names itself, as the sitemap does",
    async (path, generate, params) => {
      const metadata = await generate({
        params: Promise.resolve({ slug: "", ...params, locale }),
      });
      const listed = sitemap().find(
        (entry) => entry.url === `https://yovlo.test${path}`,
      )?.alternates?.languages;
      const own = listed?.[locale as keyof typeof listed];

      expect(own).toBe(
        locale === "en"
          ? `https://yovlo.test${path}`
          : `https://yovlo.test/ar${path === "/" ? "" : path}`,
      );
      expect(metadata.alternates?.canonical).toBe(own);
      expect(metadata.alternates?.languages).toEqual(listed);
      expect(metadata.openGraph?.url).toBe(own);
    },
  );
});

describe("a page that is not listed", () => {
  it("does not share the home page's address", async () => {
    const metadata = await welcome({
      params: Promise.resolve({ locale: "en" }),
    });
    expect(metadata.openGraph?.url).toBeUndefined();
  });
});

describe("the 404 title", () => {
  it.each([
    ["/nope", "We can't find that page"],
    ["/ar/nope", "لم نعثر على هذه الصفحة"],
  ])("is in the language of %s", async (path, title) => {
    pathname.mockReturnValue(path);
    expect((await notFound()).title).toBe(title);
  });
});
