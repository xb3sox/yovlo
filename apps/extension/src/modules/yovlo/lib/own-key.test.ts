import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";

import { runNetwork } from "./llm";
import { resetFakeSecrets } from "./secrets.fake";
import { storage } from "./storage";

vi.mock("./secrets", () => import("./secrets.fake"));

/** What each answer of the AI was asked with. */
const answer = async (...replies: Response[]) => {
  const fetch = vi.fn<typeof globalThis.fetch>();
  for (const reply of replies) fetch.mockResolvedValueOnce(reply);
  vi.stubGlobal("fetch", fetch);
  const text = await runNetwork(
    "openai",
    { system: "s", prompt: "p" },
    await storage.getSettings(),
  ).catch((error: { code?: string }) => error.code);
  const bodies = fetch.mock.calls.map(
    ([, init]) => JSON.parse(init?.body as string) as object,
  );
  return { text, bodies };
};

const refused = (message: string) =>
  Response.json({ error: { message } }, { status: 400 });
const hi = () => Response.json({ choices: [{ message: { content: "hi" } }] });

beforeEach(async () => {
  fakeBrowser.reset();
  resetFakeSecrets();
  await storage.setSettings({
    providers: { openai: { key: "k", model: "gpt-6-luna" } },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

it("asks again without the temperature when the model refuses it", async () => {
  const { text, bodies } = await answer(
    refused(
      "Unsupported value: 'temperature' does not support 0.8 with this model. Only the default (1) value is supported.",
    ),
    hi(),
  );
  expect(text).toBe("hi");
  expect(bodies).toHaveLength(2);
  expect(bodies[0]).toHaveProperty("temperature", 0.8);
  expect(bodies[1]).not.toHaveProperty("temperature");
});

it("asks once when the model takes it", async () => {
  const { text, bodies } = await answer(hi());
  expect(text).toBe("hi");
  expect(bodies).toHaveLength(1);
});

it("does not repeat other refusals", async () => {
  const { text, bodies } = await answer(refused("The model does not exist"));
  expect(text).toBe("model");
  expect(bodies).toHaveLength(1);
});
