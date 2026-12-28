import * as z from "zod";

import { config } from "@workspace/i18n";

const extensionContext = z.object({
  source: z.literal("extension"),
  version: z.string().regex(/^\d{1,4}(\.\d{1,4}){1,3}$/),
  /** Older builds of the extension still send "es": its words were dropped. */
  locale: z.preprocess(
    (l) => (l === "es" ? config.defaultLocale : l),
    z.enum(config.locales),
  ),
});

/**
 * Opened from the extension's Help: the message starts with its version and
 * language. Anything else in the query is ignored.
 */
export const contactPrefill = (search: string) => {
  const parsed = extensionContext.safeParse(
    Object.fromEntries(new URLSearchParams(search)),
  );
  return parsed.success
    ? `YOVLO extension ${parsed.data.version} · ${parsed.data.locale}\n\n`
    : "";
};
