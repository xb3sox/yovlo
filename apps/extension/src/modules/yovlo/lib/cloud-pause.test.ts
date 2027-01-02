import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { CloudPause } from "./storage";

const mocks = vi.hoisted(() => ({
  post: vi.fn<() => Promise<Response>>(),
  settings: {} as Record<string, unknown>,
  paused: false,
  pause: null as CloudPause | null,
}));

vi.mock("~/lib/messaging", () => ({
  Message: { AI_CHAT: "ai:chat" },
  sendMessage: vi.fn<() => Promise<string>>(),
}));
vi.mock("~/lib/api", () => ({
  api: { yovlo: { draft: { $post: mocks.post } } },
}));
vi.mock("~/lib/auth", () => ({
  authClient: {
    getSession: () => Promise.resolve({ user: { id: "user-1" } }),
  },
}));
vi.mock("./storage", () => ({
  storage: {
    getAutomation: () => Promise.resolve({ paused: mocks.paused }),
    getSettings: () => Promise.resolve(mocks.settings),
    getCloudAi: () => Promise.resolve(true),
    getCloudConsent: () => Promise.resolve("user-1"),
    setCloudAi: () => Promise.resolve(),
    setAiOk: () => Promise.resolve(),
    getCloudPause: () => Promise.resolve(mocks.pause),
    setCloudPause: (pause: CloudPause | null) => {
      mocks.pause = pause;
      return Promise.resolve();
    },
  },
}));

const { chatResult, testProvider } = await import("./llm");

const MINUTE = 60_000;
const down = () =>
  mocks.post.mockImplementation(() =>
    Promise.resolve(Response.json({}, { status: 503 })),
  );
const up = () =>
  mocks.post.mockImplementation(() =>
    Promise.resolve(Response.json({ text: "hey" })),
  );

/** A drafting pass on its own, or the user pressing Write. */
const auto = () => chatResult({ system: "s", prompt: "p", auto: true });
const write = () => chatResult({ system: "s", prompt: "p" });

/** Every 20 seconds for this long; returns when Cloud was asked (minutes). */
const run = async (duration: number) => {
  const asked: number[] = [];
  const start = Date.now();
  while (Date.now() - start < duration) {
    const before = mocks.post.mock.calls.length;
    await auto();
    if (mocks.post.mock.calls.length > before)
      asked.push(Math.round((Date.now() - start) / MINUTE));
    await vi.advanceTimersByTimeAsync(20_000);
  }
  return asked;
};

describe("automatic drafting during a Cloud outage", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("location", { protocol: "chrome-extension:" });
    mocks.post.mockReset();
    mocks.paused = false;
    mocks.pause = null;
    mocks.settings = { aiProvider: "cloud", aiOrder: ["cloud"] };
    down();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("asks less and less, at most 15 minutes apart", async () => {
    expect(await run(61 * MINUTE)).toEqual([0, 1, 3, 7, 15, 30, 45, 60]);
  });

  it("says Cloud has a problem while it waits", async () => {
    await auto();
    expect(await auto()).toEqual({ text: "", error: "cloud" });
    expect(mocks.post).toHaveBeenCalledTimes(1);
  });

  const usedUp = (minutes: number) => {
    const until = new Date(Date.now() + minutes * MINUTE).toISOString();
    mocks.post.mockImplementation(() =>
      Promise.resolve(
        Response.json(
          { code: "extension:ai.err.limit", until },
          { status: 429 },
        ),
      ),
    );
  };

  it("waits until a used-up plan has drafts again", async () => {
    usedUp(50);
    expect(await run(45 * MINUTE)).toEqual([0]);
    expect(await auto()).toEqual({ text: "", error: "limit" });
    // The same answer again, as on a clock that runs ahead: a minute apart.
    expect(await run(7.5 * MINUTE)).toEqual([5, 6, 7]);
  });

  it("asks a used-up plan once an hour: a failed draft gives its place back", async () => {
    usedUp(20 * 24 * 60);
    expect(await run(125 * MINUTE)).toEqual([0, 60, 120]);
    up();
    await vi.advanceTimersByTimeAsync(60 * MINUTE);
    expect((await auto()).text).toBe("hey");
    expect(mocks.pause).toBeNull();
  });

  it("ends with the next success", async () => {
    await auto();
    await vi.advanceTimersByTimeAsync(MINUTE);
    up();
    expect((await auto()).text).toBe("hey");
    expect((await auto()).text).toBe("hey");
    expect(mocks.pause).toBeNull();
  });

  it("ends when the user presses Write, and starts small again", async () => {
    await run(10 * MINUTE);
    await write();
    expect(await run(2 * MINUTE)).toEqual([1]);
  });

  it("ends when a Cloud test works", async () => {
    await auto();
    up();
    await testProvider("cloud");
    expect(mocks.pause).toBeNull();
  });

  it("Pause stops automatic fallback to Cloud but still allows Write", async () => {
    mocks.settings = {
      aiProvider: "auto",
      aiOrder: ["ollama", "cloud"],
      ollamaModel: "m",
      ollamaUrl: "http://localhost:11434",
    };
    up();
    const local = vi.fn<() => Promise<Response>>(() => {
      mocks.paused = true;
      return Promise.resolve(Response.json({}, { status: 503 }));
    });
    vi.stubGlobal("fetch", local);
    expect((await auto()).text).toBe("");
    expect(local).toHaveBeenCalledTimes(1);
    expect(mocks.post).not.toHaveBeenCalled();
    expect((await write()).text).toBe("hey");
    expect(mocks.post).toHaveBeenCalledTimes(1);
  });

  it("leaves the user's other AI providers working", async () => {
    mocks.settings = {
      aiProvider: "auto",
      aiOrder: ["cloud", "ollama"],
      ollamaModel: "m",
      ollamaUrl: "http://localhost:11434",
    };
    vi.stubGlobal(
      "fetch",
      vi
        .fn<typeof fetch>()
        .mockImplementation(() =>
          Promise.resolve(Response.json({ message: { content: "local" } })),
        ),
    );
    expect((await auto()).text).toBe("local");
    expect((await auto()).text).toBe("local");
    expect(mocks.post).toHaveBeenCalledTimes(1);
  });

  it("does not pause for the user's own limit", async () => {
    mocks.post.mockImplementation(() =>
      Promise.resolve(Response.json({}, { status: 429 })),
    );
    await auto();
    expect(mocks.pause).toBeNull();
  });
});
