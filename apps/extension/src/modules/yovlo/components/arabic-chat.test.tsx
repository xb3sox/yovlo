// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";

import en from "../../../../../../packages/i18n/src/translations/en/extension.json" with { type: "json" };
import { AiNeedContext, useAiNeed, withArabic } from "../lib/ai-need";
import { AiNotice, ChatAi, DraftProblem } from "./panel/ai-notice";

import type { AiNeedState } from "../lib/ai-need";
import type { Conversation } from "../lib/storage";
import type { ReactNode } from "react";
import type { Root } from "react-dom/client";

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

const ready: AiNeedState = {
  need: null,
  canTry: false,
  freeDrafts: null,
  canSendAlone: true,
  writesOnOpen: true,
  plusOnSale: false,
};
const ai = withArabic(ready, {
  ...ready,
  need: "connect",
  writesOnOpen: false,
  skipsBrowser: true,
});
const chat = (content: string): Conversation => ({
  matchId: "m1",
  name: "Sam",
  messages: [{ role: "them", content }],
  updatedAt: 0,
});

let root: Root;
let host: HTMLElement;
const show = async (c: Conversation, screen: ReactNode) => {
  await act(async () =>
    root.render(
      <AiNeedContext.Provider value={ai}>
        <ChatAi c={c}>{screen}</ChatAi>
      </AiNeedContext.Provider>,
    ),
  );
  return host.textContent;
};

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fakeBrowser.reset();
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

it("an Arabic chat says why, once, and leads to another AI", async () => {
  const text = await show(chat("شلونك اليوم؟"), <AiNotice isAnswer />);
  expect(text).toContain(en.ai.err.arabic);
  expect(text).toContain(en.ai.connect);
  expect(text).not.toContain(en.ai.none);
  expect(text).not.toContain(en.ai.pick);
});

it("an English chat beside it is ready", async () => {
  expect(await show(chat("how are you?"), <AiNotice isAnswer />)).toBe("");
});

const Next = ({ c }: { c: Conversation }) => String(useAiNeed(c).writesOnOpen);

it("the next chat goes by its own language, not this one's", async () => {
  const [arabic, english] = [chat("شلونك اليوم؟"), chat("how are you?")];
  expect(await show(arabic, <Next c={english} />)).toBe("true");
  expect(await show(english, <Next c={arabic} />)).toBe("false");
});

it("notes in Arabic on an English chat lead to the settings", async () => {
  const text = await show(
    chat("how are you?"),
    <DraftProblem failed="ai.err.arabic" onReady={() => undefined} />,
  );
  expect(text).toBe(en.ai.err.arabic + en.ai.open);
});
