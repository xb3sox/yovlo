// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";

import en from "../../../../../../packages/i18n/src/translations/en/extension.json" with { type: "json" };
import { FirstRun } from "./screens/first-run";

import type { Root } from "react-dom/client";

const retry = vi.fn<() => void>();
/** Signed in, and the plan could not be asked for. */
vi.mock("../lib/account", async (original) => ({
  ...(await original<object>()),
  useAccount: () => ({
    user: { id: "u1" },
    cloudAi: false,
    freeDrafts: null,
    isPending: false,
    retry,
  }),
}));
vi.mock("../lib/secrets", () => import("../lib/secrets.fake"));
/** The real English text, without loading the i18n runtime. */
vi.mock("@workspace/i18n", async (original) => ({
  ...(await original<object>()),
  useTranslation: () => ({
    t: (key: string) => {
      const text = key
        .split(".")
        .reduce<unknown>(
          (at, part) => (at as Record<string, unknown> | undefined)?.[part],
          en,
        );
      return typeof text === "string" ? text : key;
    },
    i18n: { language: "en" },
  }),
}));

let root: Root;
let host: HTMLElement;
const tap = async (name: string) => {
  const button = [
    ...host.querySelectorAll<HTMLElement>("button, [role=checkbox]"),
  ].find((el) =>
    (el.getAttribute("aria-label") ?? el.textContent ?? "").includes(name),
  );
  expect(button).toBeDefined();
  await act(async () => button?.click());
  await act(() => vi.advanceTimersByTimeAsync(300));
};

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("chrome", fakeBrowser);
  vi.stubGlobal("scrollTo", () => undefined);
  vi.useFakeTimers({ shouldAdvanceTime: true });
  fakeBrowser.reset();
  fakeBrowser.permissions.getAll = async () => ({
    permissions: [],
    origins: [],
  });
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () =>
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <FirstRun />
      </QueryClientProvider>,
    ),
  );
  await act(() => vi.advanceTimersByTimeAsync(300));
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("keeps the keyboard on the new step, and Try again asks for the plan", async () => {
  // The first screen takes no focus nobody asked for.
  expect(document.activeElement).toBe(document.body);
  await act(async () =>
    host.querySelector<HTMLElement>("[role=checkbox]")?.click(),
  );
  await tap(en.onb.start);
  expect(document.activeElement).toBe(host.querySelector("main"));
  await tap(en.disclosure.accept);
  expect(document.activeElement).toBe(host.querySelector("main"));
  await tap(en.settings.ai.cloud);
  expect(document.activeElement).toBe(host.querySelector("main"));
  expect(host.textContent).toContain(en.onb.cloud.unavailable);
  await tap(en.common.tryAgain);
  expect(retry).toHaveBeenCalledOnce();
});
