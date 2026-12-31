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
  const settings = await storage.getSettings();
  const text = await runNetwork(
    settings.providers.groq ? "groq" : "openai",
    { system: "s", prompt: "p" },
    settings,
  ).catch((error: { code?: string }) => error.code);
  const bodies = fetch.mock.calls.map(
    ([, init]) => JSON.parse(init?.body as string) as object,
  );
  return { text, bodies };
};

const use = (provider: "openai" | "groq", model: string) =>
  storage.setSettings({ providers: { [provider]: { key: "k", model } } });

const refused = (message: string) =>
  Response.json({ error: { message } }, { status: 400 });
const hi = () => Response.json({ choices: [{ message: { content: "hi" } }] });

beforeEach(async () => {
  fakeBrowser.reset();
  resetFakeSecrets();
  await use("openai", "gpt-6-luna");
});

afterEach(() => {
  vi.unstubAllGlobals();
});

it("has OpenAI's newer models think little, in one request", async () => {
  const { bodies } = await answer(hi());
  expect(bodies).toHaveLength(1);
  expect(bodies[0]).toHaveProperty("reasoning_effort", "low");
  expect(bodies[0]).not.toHaveProperty("temperature");
});

it("asks again without the effort when the model refuses it", async () => {
  const { text, bodies } = await answer(
    refused("Unsupported parameter: 'reasoning_effort'."),
    hi(),
  );
  expect(text).toBe("hi");
  expect(bodies[1]).not.toHaveProperty("reasoning_effort");
});

it("sends the effort to no other provider or older model", async () => {
  await use("openai", "gpt-4.1-mini");
  expect((await answer(hi())).bodies[0]).not.toHaveProperty("reasoning_effort");
  await use("groq", "openai/gpt-oss-120b");
  expect((await answer(hi())).bodies[0]).not.toHaveProperty("reasoning_effort");
});

it("asks again without the temperature when the model refuses it", async () => {
  await use("openai", "some-new-model");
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

it("asks gpt-5.2, which doesn't think unless told to, as before", async () => {
  await use("openai", "gpt-5.2");
  const { bodies } = await answer(hi());
  expect(bodies[0]).toHaveProperty("temperature", 0.8);
  expect(bodies[0]).not.toHaveProperty("reasoning_effort");
});

it("has a model that refuses the temperature think little", async () => {
  await use("openai", "gpt-5.9");
  const { text, bodies } = await answer(refused("'temperature' no"), hi());
  expect(text).toBe("hi");
  expect(bodies[1]).toHaveProperty("reasoning_effort", "low");
});

it("does not repeat other refusals", async () => {
  const { text, bodies } = await answer(refused("The model does not exist"));
  expect(text).toBe("model");
  expect(bodies).toHaveLength(1);
});
