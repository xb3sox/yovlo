import { isGif } from "./gif";

import type { Conversation, Message } from "./storage";

/**
 * A message in the user's own words. What Autopilot wrote is left out: YOVLO
 * must not learn from itself. A text the user tapped Send on counts.
 */
export const isOwn = (
  c: Pick<Conversation, "autoTried" | "manual">,
  m: Message,
) =>
  m.role === "me" &&
  !isGif(m) &&
  (!c.autoTried?.includes(m.content) || c.manual?.includes(m.content) === true);
