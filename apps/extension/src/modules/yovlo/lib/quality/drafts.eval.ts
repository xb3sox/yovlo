import { mkdir, writeFile } from "node:fs/promises";
import { beforeEach, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";

import { SERVER_RULES } from "@workspace/api/lib/draft-rules";

import { draftFor } from "../ai";
import { chatResult } from "../llm";
import { storage } from "../storage";
import { CASES, localeOf, problemsOf, toChat } from "./cases";

import type * as Llm from "../llm";

// Asks a real AI for a draft in each test chat, as YOVLO Cloud does, and writes
// them to build/quality.md to read. Never part of `pnpm test`: it costs money.
// Free with an AI on this computer: EVAL_URL=http://localhost:11434/v1.

vi.mock("../secrets", () => import("../secrets.fake"));
vi.mock("../llm", async (original) => ({
  ...(await original<typeof Llm>()),
  chatResult: vi.fn<typeof Llm.chatResult>(),
}));

const PAID_URL = "https://api.openai.com/v1";
const {
  EVAL_URL = PAID_URL,
  EVAL_MODEL = "gpt-6-luna",
  EVAL_PAID,
  OPENAI_API_KEY = "",
} = process.env;
const isLocal = ["localhost", "127.0.0.1"].includes(new URL(EVAL_URL).hostname);
/** At once: enough to finish in a minute, not enough to hit a rate limit. */
const AT_ONCE = 5;
const REPORT = "build/quality.md";

interface Answer {
  output?: Array<{ content?: Array<{ text?: string }> }>;
  usage?: { input_tokens: number; output_tokens: number };
}
const used = { calls: 0, failed: 0, input: 0, output: 0 };

const request = async ({ system, prompt, temperature }: Llm.ChatOptions) => {
  const response = await fetch(`${EVAL_URL}/responses`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      // The key goes to its own provider only.
      ...(!isLocal && { Authorization: `Bearer ${OPENAI_API_KEY}` }),
    },
    body: JSON.stringify({
      model: EVAL_MODEL,
      instructions: `${SERVER_RULES}\n\n${system}`,
      input: prompt,
      // Cloud's model takes none: the SDK there leaves it out, too.
      ...(isLocal && { temperature }),
      max_output_tokens: 512,
      store: false,
    }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`The AI answered ${response.status}`);
  const { output = [], usage } = (await response.json()) as Answer;
  used.input += usage?.input_tokens ?? 0;
  used.output += usage?.output_tokens ?? 0;
  const text = output
    .flatMap(({ content = [] }) => content.map((part) => part.text ?? ""))
    .join("");
  return { text: text.trim() };
};

/** One bad answer doesn't waste the ones already paid for. */
const ask = async (options: Llm.ChatOptions) => {
  used.calls += 1;
  try {
    return await request(options);
  } catch (error) {
    used.failed += 1;
    console.warn(error);
    return { text: "" };
  }
};

beforeEach(() => fakeBrowser.reset());

it("writes a draft for every test chat", async () => {
  if (!isLocal && EVAL_URL !== PAID_URL)
    throw new Error("EVAL_URL is for an AI on this computer.");
  if (!isLocal && (EVAL_PAID !== "1" || !OPENAI_API_KEY))
    throw new Error("This costs money: set EVAL_PAID=1 and OPENAI_API_KEY.");
  vi.mocked(chatResult).mockImplementation(ask);

  const rows: string[] = [];
  let clean = 0;
  // The panel's language is one setting: one language after the other.
  for (const locale of ["en", "ar"] as const) {
    await storage.setSettings({ locale });
    const tests = CASES.filter((test) => localeOf(test) === locale);
    for (let i = 0; i < tests.length; i += AT_ONCE) {
      const batch = tests.slice(i, i + AT_ONCE);
      rows.push(
        ...(await Promise.all(
          batch.map(async (test) => {
            // Three options, as a tap on Write asks for; the first one shows.
            const { text, options = [text] } = await draftFor(
              toChat(test),
              "auto",
              undefined,
              true,
            );
            const problems = problemsOf(test, text);
            if (!problems.length) clean += 1;
            return [
              `## ${test.id}${problems.length ? `: ${problems.join(", ")}` : ""}`,
              ...test.chat.map(([who, words]) => `> ${who}: ${words}\n`),
              `Wants: ${test.wants}\n`,
              ...options.map((option) => `- ${option}`),
            ].join("\n");
          }),
        )),
      );
    }
  }

  const summary = `${clean} of ${CASES.length} pass the rules. ${EVAL_MODEL}, ${used.calls} calls (${used.failed} failed), ${used.input} tokens in, ${used.output} out.`;
  await mkdir("build", { recursive: true });
  await writeFile(REPORT, `# Drafts\n\n${summary}\n\n${rows.join("\n\n")}\n`);
  console.info(`${summary} Read them in ${REPORT}.`);
  expect(rows).toHaveLength(CASES.length);
});
