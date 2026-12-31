import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";

import { draftFor, saysRules } from "./ai";
import { chatResult } from "./llm";
import { DEFAULT_ORDER, OLD_ORDER } from "./providers";
import { normalizeAi, storage } from "./storage";

import type * as Llm from "./llm";
import type { Conversation } from "./storage";

vi.mock("./secrets", () => import("./secrets.fake"));
vi.mock("./llm", async (original) => ({
  ...(await original<typeof Llm>()),
  chatResult: vi.fn<typeof Llm.chatResult>(),
}));

const chat = (...lines: Array<["me" | "them", string]>): Conversation => ({
  matchId: "m",
  name: "Sara",
  messages: lines.map(([role, content]) => ({ role, content })),
  triage: { category: "needs_reply", reason: "", at: 0 },
  updatedAt: 0,
});
const phonk = chat(["me", "وش تسمعين الحين؟"], ["them", "فونك"]);
const options = (...list: string[]) => ({
  text: JSON.stringify({ meaning: "Phonk music.", options: list }),
});
const asked = () => vi.mocked(chatResult).mock.calls[0]![0];

const at = (id: "openai" | "groq") => DEFAULT_ORDER.indexOf(id);

beforeEach(() => {
  fakeBrowser.reset();
  vi.mocked(chatResult).mockReset().mockResolvedValue({ text: "" });
});

describe("a reply is about this chat", () => {
  it("never says YOVLO's own rules to them", async () => {
    vi.mocked(chatResult).mockResolvedValueOnce(
      options(
        "هنا على تيندر كفاية، ما تحتاج رقم 😅",
        "فونك؟ ذوقك صاحي وأنا نايم",
      ),
    );
    const { text } = await draftFor(phonk, "auto", undefined, true);
    expect(text).toBe("فونك؟ ذوقك صاحي وأنا نايم");
  });

  it("may talk about a number when they did", () => {
    const wants = chat(["them", "عطني رقمك"]);
    expect(saysRules("خلنا بدون رقم الحين 😅", wants)).toBe(false);
    expect(saysRules("خلنا بدون رقم الحين 😅", phonk)).toBe(true);
  });

  it("asks what they meant first, and leaves the rule out of the question", async () => {
    await draftFor(phonk, "auto", undefined, true);
    expect(asked().system).toContain('"meaning"');
    expect(asked().prompt).not.toMatch(/Tinder|phone/);
  });

  it("does not answer an old message when the user wrote last", async () => {
    await draftFor(chat(["them", "وانت؟"], ["me", "أنا سالم"]));
    expect(asked().prompt).toContain('The user wrote last ("أنا سالم")');
    expect(asked().prompt).not.toContain("as an answer to that");
  });

  it("asks again when the dialect is not theirs", async () => {
    vi.mocked(chatResult)
      .mockResolvedValueOnce({ text: "لسه مش عارف عايز ايه" })
      .mockResolvedValueOnce({ text: "الفونك يبي سماعة تتحمل" });
    const { text } = await draftFor(phonk);
    expect(text).toBe("الفونك يبي سماعة تتحمل");
  });
});

describe("which AI writes", () => {
  it("is the one they pay for, before the free ones", () => {
    expect(at("openai")).toBeLessThan(at("groq"));
  });

  it("changes an order nobody chose, and keeps a chosen one", async () => {
    const settings = await storage.getSettings();
    const orderOf = (aiOrder: typeof OLD_ORDER) =>
      normalizeAi({ ...settings, aiOrder }).aiOrder;
    expect(orderOf(OLD_ORDER)).toEqual(DEFAULT_ORDER);
    expect(orderOf(["groq", "openai"])[0]).toBe("groq");
  });
});
