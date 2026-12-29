// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { storage as browserStorage } from "wxt/utils/storage";

import en from "../../../../../../packages/i18n/src/translations/en/extension.json" with { type: "json" };
import { AiNeedContext, useAiNeed } from "../lib/ai-need";
import { fakeSecrets, resetFakeSecrets } from "../lib/secrets.fake";
import { isAllOff, KEYS, MODES, storage } from "../lib/storage";
import { NavContext } from "./panel/kit";
import { Autopilot } from "./screens/autopilot";
import { SettingsScreen } from "./screens/settings";

import type { Detail, Nav, SettingsPage } from "./panel/kit";
import type { Root } from "react-dom/client";

const account = vi.hoisted(() => ({
  now: {
    user: null as { id: string; name: string; email: string } | null,
    cloudAi: false,
    freeDrafts: null as number | null,
    isPending: false,
  },
}));

/** The real English text, with its values filled in. */
vi.mock("@workspace/i18n", async (original) => ({
  ...(await original<object>()),
  useTranslation: () => ({
    t: (key: string, values: Record<string, unknown> = {}) => {
      const text = key
        .split(".")
        .reduce<unknown>(
          (at, part) => (at as Record<string, unknown> | undefined)?.[part],
          en,
        );
      return typeof text === "string"
        ? text.replace(/\{\{(\w+)\}\}/g, (_, name: string) =>
            String(values[name]),
          )
        : key;
    },
    i18n: { language: "en" },
  }),
}));
vi.mock("../lib/secrets", () => import("../lib/secrets.fake"));
vi.mock("../lib/account", async (original) => ({
  ...(await original<object>()),
  useAccount: () => account.now,
}));
vi.mock("../lib/sync", async (original) => ({
  ...(await original<object>()),
  // Its own rules are in `delete-all.test.ts`.
  deleteAllData: () => Promise.resolve("done"),
}));
// CI has no site address: the help link is not what we test.
vi.mock("~/config/app", () => ({
  appConfig: {
    name: "YOVLO",
    url: "https://yovlo.test",
    locale: "en",
    version: "0",
    theme: {},
  },
}));

const open = vi.fn<(detail: Detail) => void>();
const home = vi.fn<() => void>();
const nav: Nav = {
  detail: null,
  home,
  open,
  back: () => undefined,
};

let root: Root;
let host: HTMLElement;

/** The page as someone sees it whose AI cannot write alone. */
const Unready = () => (
  <AiNeedContext.Provider value={{ ...useAiNeed(), canSendAlone: false }}>
    <Autopilot />
  </AiNeedContext.Provider>
);

const show = async (page?: SettingsPage | "autopilot", isUnready = false) => {
  await act(async () =>
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <NavContext.Provider value={nav}>
          {isUnready ? (
            <Unready />
          ) : page === "autopilot" ? (
            <Autopilot />
          ) : (
            <SettingsScreen page={page} />
          )}
        </NavContext.Provider>
      </QueryClientProvider>,
    ),
  );
  await act(() => vi.advanceTimersByTimeAsync(500));
};
const row = (page: SettingsPage | "autopilot") =>
  host.querySelector<HTMLElement>(`[data-page="${page}"]`);
/** What is picked in the radio group with this name. */
const picked = (group: string) =>
  host.querySelector(
    `[role="radiogroup"][aria-label="${group}"] [aria-checked="true"]`,
  )?.textContent;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("chrome", fakeBrowser);
  vi.useFakeTimers({ shouldAdvanceTime: true });
  fakeBrowser.reset();
  fakeBrowser.permissions.getAll = async () => ({
    permissions: [],
    origins: [],
  });
  resetFakeSecrets();
  open.mockClear();
  account.now = {
    user: null,
    cloudAi: false,
    freeDrafts: null,
    isPending: false,
  };
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Delete all data", () => {
  it("ends on Chats, so the next first run does too", async () => {
    await show("data");
    const wipe = () =>
      [...host.querySelectorAll("button")].find(
        (el) => el.textContent?.trim() === en.settings.wipe,
      );
    await act(async () => wipe()?.click());
    expect(home).not.toHaveBeenCalled();
    await act(async () => wipe()?.click());
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(home).toHaveBeenCalledOnce();
  });
});

describe("the Settings list", () => {
  it("has its rows in three groups, each opening its page", async () => {
    await show();
    const pages = [...host.querySelectorAll<HTMLElement>("[data-page]")];
    expect(pages.map((el) => el.dataset.page)).toEqual([
      "account",
      "goal",
      "dealBreakers",
      "profile",
      "autopilot",
      "style",
      "ask",
      "ai",
      "data",
      "help",
    ]);
    row("data")?.click();
    expect(open).toHaveBeenCalledWith({ screen: "settings", page: "data" });
    row("autopilot")?.click();
    expect(open).toHaveBeenLastCalledWith({ screen: "autopilot" });
  });

  it("shows no drafts bar signed out, and what is left once signed in", async () => {
    await show();
    expect(host.textContent).not.toContain("free drafts left");
    expect(row("account")?.textContent).toContain(en.account.signIn);
    expect(row("ai")?.textContent).toContain(en.settings.notSetUp);

    account.now = {
      ...account.now,
      user: { id: "u1", name: "Sam", email: "sam@example.com" },
      freeDrafts: 4,
    };
    await storage.setFreeConsent("u1");
    await show();
    expect(host.textContent).toContain("4 of 20 free drafts left");
    expect(row("account")?.textContent).toContain(en.account.free);
    expect(row("ai")?.textContent).toContain(en.settings.ai.cloud);
  });
});

/** Settings as 0.4.0 saved them, in both places. */
const upgrade = async () => {
  const guarded = {
    actions: { swipe: "auto", chat: "auto", followUp: "off", askOut: "ask" },
    aiProvider: "auto",
    aiOrder: ["groq", "builtin", "ollama", "cloud"],
    providers: { groq: { key: "", keySet: true, model: "m" } },
  };
  await browserStorage.setItem(`local:${KEYS.settings}`, {
    onboarded: true,
    disclosureAccepted: 1,
    riskAccepted: true,
    intent: "casual",
    goalNote: "someone kind",
    tone: "witty",
    styleNotes: "no emoji",
    boundaries: ["smoker"],
    askWay: "instagram",
    handles: { snapchat: "", instagram: "@sam" },
    autoTo: "replies",
    ...guarded,
  });
  fakeSecrets.guarded = guarded as typeof fakeSecrets.guarded;
  await browserStorage.setItem("local:autoRegion", {
    allowed: true,
    at: Date.now(),
  });
  await storage.setKillSwitches({ automation: true, photos: true });
};

const saved = async () => (await storage.getSavedSettings()).actions;

describe("Write drafts", () => {
  it("says what it needs while no AI can write alone", async () => {
    await show("autopilot");
    expect(host.textContent).not.toContain(en.autopilot.needsAi);
    await show("autopilot", true);
    expect(host.textContent).toContain(en.autopilot.needsAi);
  });
});

/** The switch is a button; its label points at the input after it. */
const draftsSwitch = () =>
  host
    .querySelector('label[for="write-drafts"]')
    ?.querySelector<HTMLElement>('[role="switch"]');

describe("settings saved by 0.4.0", () => {
  beforeEach(upgrade);

  it("ask first where only some messages went out, Off stays off", async () => {
    await show("autopilot");
    const drafts = draftsSwitch();
    expect(drafts?.getAttribute("aria-checked")).toBe("true");
    expect((await storage.getSavedSettings()).actions).toEqual({
      swipe: "off",
      chat: "ask",
      followUp: "off",
      askOut: "ask",
    });
  });

  it("stop writing by themselves with one switch, and start again", async () => {
    await show("autopilot");
    await act(async () => draftsSwitch()?.click());
    await act(() => vi.advanceTimersByTimeAsync(500));
    expect(isAllOff(await saved())).toBe(true);
    await act(async () => draftsSwitch()?.click());
    await act(() => vi.advanceTimersByTimeAsync(500));
    expect(await saved()).toEqual(MODES.copilot);
  });

  it("keep what shapes a draft", async () => {
    const values = () =>
      [
        ...host.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
          "input, textarea",
        ),
      ].map((el) => el.value);
    // The list says what is set; each row opens where it changes.
    await show();
    expect(row("goal")?.textContent).toContain(en.intent.casual);
    expect(row("ask")?.textContent).toContain(en.ask.instagram);
    expect(row("dealBreakers")?.textContent).toContain("smoker");
    await show("goal");
    expect(picked(en.goal.title)).toContain(en.intent.casual);
    expect(values()).toContain("someone kind");
    await show("style");
    expect(values()).toContain("no emoji");
    await show("ask");
    expect(picked(en.ask.title)).toContain(en.ask.instagram);
    expect(values()).toEqual(["@sam"]);
    await show("dealBreakers");
    expect(host.textContent).toContain("smoker");
  });

  it("keep their own AI first, and it stays editable", async () => {
    await show();
    expect(row("ai")?.textContent).toContain("Groq");
    await show("ownAi");
    const names = [...host.querySelectorAll('[aria-controls^="ai-"]')].map(
      (el) => el.getAttribute("aria-controls"),
    );
    expect(names[0]).toBe("ai-groq");
    expect(host.querySelector('[role="status"]')).not.toBeNull();
  });

  it("this computer has one place: the AI page", async () => {
    vi.stubGlobal("LanguageModel", {
      availability: () => Promise.resolve("available"),
    });
    await storage.setSettings({
      aiProvider: "auto",
      providers: {},
      aiOrder: ["builtin", "ollama", "cloud", "groq"],
    });
    await show("ai");
    expect(host.querySelector('[role="status"]')).not.toBeNull();
    await show("ownAi");
    expect(host.querySelector('[role="status"]')).toBeNull();
    expect(host.querySelector('[aria-controls="ai-builtin"]')).toBeNull();
  });
});
