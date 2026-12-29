import type { Message } from "./storage";

/** What a GIF is saved as: YOVLO can't see it, only that it was sent. */
export const GIF = "[GIF]";

export const isGif = ({ content }: Pick<Message, "content">) => content === GIF;
