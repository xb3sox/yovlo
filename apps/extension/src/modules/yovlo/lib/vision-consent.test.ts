// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";

import { describePhoto } from "./ai";
import { checkDone } from "./checked.fake";
import { listModels } from "./llm";
import { storage } from "./storage";

import type * as Llm from "./llm";

vi.mock("./secrets", () => import("./secrets.fake"));
vi.mock("./llm", async (original) => ({
  ...(await original<typeof Llm>()),
  listModels: vi.fn<typeof Llm.listModels>(),
}));

const stop = () => storage.setSettings({ usePhotos: false });

describe("photo consent during a vision request", () => {
  beforeEach(async () => {
    fakeBrowser.reset();
    vi.stubGlobal("location", { protocol: "chrome-extension:" });
    vi.resetAllMocks();
    await storage.setSettings({
      aiProvider: "auto",
      aiOrder: ["ollama", "builtin"],
      usePhotos: true,
    });
    await storage.setKillSwitches({ automation: true, photos: true });
    await checkDone();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("does not download a photo when the remote switch is off", async () => {
    await storage.setKillSwitches({ automation: true, photos: false });
    const load = vi.fn<typeof fetch>().mockRejectedValue(new Error("offline"));
    vi.stubGlobal("fetch", load);
    expect(await describePhoto("https://example.org/fixture.jpg")).toBe("");
    expect(load).not.toHaveBeenCalled();
  });

  it.each([
    "download",
    "model lookup",
    "permission",
    "fallback",
    "session setup",
    "response",
    "never",
  ])("respects a stop during %s", async (stage) => {
    const upload = vi.fn<typeof fetch>(async () => {
      if (stage === "fallback")
        await storage.setKillSwitches({ automation: true, photos: false });
      throw new Error("unavailable");
    });
    const fetchPhoto = vi.fn<typeof fetch>(async (url, init) => {
      if (init?.method === "POST") return upload(url, init);
      if (stage === "download") await stop();
      const response = new Response();
      response.blob = () => Promise.resolve(new Blob(["fixture"]));
      return response;
    });
    vi.stubGlobal("fetch", fetchPhoto);
    vi.stubGlobal("chrome", {
      permissions: {
        contains: async () => {
          if (stage === "permission") await stop();
          return true;
        },
      },
    });
    vi.mocked(listModels).mockImplementation(async () => {
      if (stage === "model lookup") await stop();
      return ["llava"];
    });
    const note = "a copper telescope";
    const prompt = vi.fn<() => Promise<string>>(async () => {
      if (stage === "response") await stop();
      return note;
    });
    const destroy = vi.fn<() => void>();
    vi.stubGlobal("LanguageModel", {
      create: async () => {
        if (stage === "session setup") await stop();
        return { prompt, destroy };
      },
    });

    const result = await describePhoto("https://example.org/fixture.jpg");
    expect(fetchPhoto).toHaveBeenCalledWith(
      "https://example.org/fixture.jpg",
      expect.anything(),
    );
    expect(upload).toHaveBeenCalledTimes(
      stage === "download" || stage === "model lookup" || stage === "permission"
        ? 0
        : 1,
    );
    expect(prompt).toHaveBeenCalledTimes(
      stage === "never" || stage === "response" ? 1 : 0,
    );
    if (stage === "session setup") expect(destroy).toHaveBeenCalledOnce();
    expect(result).toBe(stage === "never" ? note : "");
  });
});
