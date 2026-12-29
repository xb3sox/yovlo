import { defineConfig } from "vitest/config";
import { WxtVitest } from "wxt/testing/vitest-plugin";

/** `pnpm eval:drafts`: asks a real AI, so it is never part of `pnpm test`. */
export default defineConfig({
  plugins: [WxtVitest()],
  test: { include: ["src/**/*.eval.ts"], testTimeout: 300_000 },
});
