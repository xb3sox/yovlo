import { defineExtensionMessaging } from "@webext-core/messaging";

import type { AiChatRequest } from "~/modules/yovlo/lib/llm";
import type { OutboxOp } from "~/modules/yovlo/lib/outbox";
import type { Settings } from "~/modules/yovlo/lib/storage";

export const Message = {
  /** Content script → background: network AI call (tinder's CSP blocks it). */
  AI_CHAT: "yovlo:aiChat",
  /** Panel → tinder tab: show this /app/… page in place (no reload). */
  OPEN_PATH: "yovlo:openPath",
  /** Panel → tinder tab: does this tab still run YOVLO? */
  PING: "yovlo:ping",
  /** Tinder tab → panel: the user clicked this chat in Tinder. */
  CHAT_OPENED: "yovlo:chatOpened",
  /** Panel or tinder tab → background: one outbox change, run in order. */
  OUTBOX: "yovlo:outbox",
  /** Tinder tab → background: a settings change (never actions or AI). */
  SETTINGS: "yovlo:settings",
} as const;

export type Message = (typeof Message)[keyof typeof Message];

interface Messages {
  [Message.AI_CHAT]: (request: AiChatRequest) => string;
  [Message.OPEN_PATH]: (path: string) => boolean;
  [Message.PING]: () => boolean;
  [Message.CHAT_OPENED]: (matchId: string) => void;
  [Message.OUTBOX]: (op: OutboxOp) => boolean;
  [Message.SETTINGS]: (patch: Partial<Settings>) => boolean;
}

// eslint-disable-next-line @typescript-eslint/unbound-method
export const { onMessage, sendMessage } = defineExtensionMessaging<Messages>();
