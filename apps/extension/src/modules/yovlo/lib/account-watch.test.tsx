// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";

import { useAccountWatch } from "./account-watch";

import type { Root } from "react-dom/client";

const { panel, server, refetch } = vi.hoisted(() => ({
  /** Who the panel thinks is signed in, and who the site says is. */
  panel: { id: null as string | null },
  server: { id: null as string | null, isDown: false },
  refetch: vi.fn<() => Promise<void>>(),
}));
const sessionOf = (id: string | null) => (id ? { user: { id } } : null);

const SITE = "https://yovlo.test";
vi.mock("~/config/app", () => ({ appConfig: { url: "https://yovlo.test" } }));
vi.mock("~/lib/auth", () => ({
  authClient: {
    useSession: () => ({ data: sessionOf(panel.id), refetch }),
    getSession: async () => {
      if (server.isDown) throw new Error("offline");
      return sessionOf(server.id);
    },
  },
}));

let root: Root;
let client: QueryClient;
const Watch = () => {
  useAccountWatch();
  return null;
};
const show = () =>
  act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <Watch />
      </QueryClientProvider>,
    ),
  );
const settle = () => act(() => vi.advanceTimersByTimeAsync(600));
const loaded = async (url: string) => {
  await fakeBrowser.tabs.onUpdated.trigger(1, { status: "complete" }, {
    url,
  } as never);
  await settle();
};
const site = `${SITE}/dashboard`;

describe("the panel follows the account on the site", () => {
  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("chrome", fakeBrowser);
    vi.useFakeTimers();
    fakeBrowser.reset();
    refetch.mockReset();
    panel.id = null;
    Object.assign(server, { id: null, isDown: false });
    client = new QueryClient();
    root = createRoot(document.createElement("div"));
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it.each([
    ["signing in", null, "sam"],
    ["signing out", "sam", null],
    ["another account", "sam", "mia"],
  ])("%s in a tab reaches the panel", async (_, before, after) => {
    panel.id = before;
    server.id = after;
    await show();
    await loaded(site);
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("a sign-out right as the sign-in arrives is not lost", async () => {
    await show();
    // The site signs out and reloads; only then does the panel show the user.
    await fakeBrowser.tabs.onUpdated.trigger(1, { status: "complete" }, {
      url: site,
    } as never);
    panel.id = "sam";
    await show();
    await settle();
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("also looks again when the user comes back to the panel", async () => {
    server.id = "sam";
    await show();
    window.dispatchEvent(new Event("focus"));
    await settle();
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("shows nothing loading when nobody signed in, or other pages load", async () => {
    await show();
    await loaded(site);
    server.id = "sam";
    await loaded("https://example.com/");
    expect(refetch).not.toHaveBeenCalled();
  });

  it("the same account: asks for its plan again", async () => {
    panel.id = server.id = "sam";
    const plan = vi.spyOn(client, "invalidateQueries");
    await show();
    await loaded(site);
    expect(plan).toHaveBeenCalledWith({ queryKey: ["yovlo", "cloud"] });
    expect(refetch).not.toHaveBeenCalled();
  });

  it("offline, what the panel knew stays", async () => {
    panel.id = "sam";
    server.isDown = true;
    await show();
    await loaded(site);
    expect(refetch).not.toHaveBeenCalled();
  });
});
