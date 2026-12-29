// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { MobileStore, SubscriptionStatus } from "@workspace/billing";
import { I18nProvider, loadLocaleResources } from "@workspace/i18n";

import { DeleteAccount } from "./delete-account";

import type { User } from "@workspace/auth";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn<() => void>() }),
  usePathname: () => "/",
  useParams: () => ({}),
}));
vi.mock("~/config/app", () => ({
  appConfig: { url: "http://localhost:3000" },
}));
vi.mock("~/lib/auth/client", () => ({
  authClient: { useSession: () => ({ data: null }) },
}));
vi.mock("../../lib/api", () => ({
  user: { mutations: { delete: { user: {}, anonymous: {} } } },
}));
vi.mock("~/modules/billing/lib/api", () => ({
  billing: {
    queries: {
      summary: { get: () => ({ queryKey: ["summary"], queryFn: () => [] }) },
    },
  },
}));
vi.mock("~/modules/organization/lib/api", () => ({
  organization: {
    queries: {
      getBlockingAccountDeletion: () => ({
        queryKey: ["organizations"],
        queryFn: () => [],
      }),
    },
  },
}));

const render = async (
  locale: string,
  subscriptions: { status: SubscriptionStatus; store: string }[],
) => {
  const client = new QueryClient();
  // As the server stores them: an app store's come through RevenueCat.
  client.setQueryData(
    ["summary"],
    subscriptions.map((subscription) => ({
      provider: subscription.store === "stripe" ? "stripe" : "revenuecat",
      subscriptions: [subscription],
    })),
  );
  client.setQueryData(["organizations"], []);
  const container = document.createElement("div");
  container.innerHTML = renderToStaticMarkup(
    <I18nProvider
      locale={locale}
      defaultLocale="en"
      resources={await loadLocaleResources(locale)}
    >
      <QueryClientProvider client={client}>
        <DeleteAccount user={{ id: "me", isAnonymous: false } as User} />
      </QueryClientProvider>
    </I18nProvider>,
  );
  return {
    text: container.textContent ?? "",
    canDelete: !container.querySelector("button")?.hasAttribute("disabled"),
    hasRefundLink: !!container.querySelector('a[href*="refund-policy"]'),
  };
};

const active = (store: string) => ({
  status: SubscriptionStatus.ACTIVE,
  store,
});

describe("deleting an account", () => {
  it.each([
    ["en", "Your plan ends right away"],
    ["ar", "تنتهي خطتك فورًا"],
  ])("says that the plan ends with it (%s)", async (locale, words) => {
    const { text, canDelete, hasRefundLink } = await render(locale, [
      active("stripe"),
    ]);
    expect(text).toContain(words);
    expect({ canDelete, hasRefundLink }).toEqual({
      canDelete: true,
      hasRefundLink: true,
    });
  });

  it.each([MobileStore.APP_STORE, "mac_app_store"])(
    "waits for a plan that only an app store can end (%s)",
    async (store) => {
      const { text, canDelete } = await render("en", [
        active("stripe"),
        active(store),
      ]);
      expect(text).toContain("Cancel it where you bought it.");
      expect(text).not.toContain("Your plan ends right away");
      expect(canDelete).toBe(false);
    },
  );

  it("says nothing about a plan when there is none left", async () => {
    const { text, canDelete } = await render("en", [
      { status: SubscriptionStatus.CANCELED, store: "stripe" },
    ]);
    expect(text).not.toContain("Your plan ends right away");
    expect(canDelete).toBe(true);
  });
});
