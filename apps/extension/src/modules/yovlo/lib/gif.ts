import type { Message } from "./storage";

/** What a GIF, video or voice note is saved as: YOVLO only knows it was sent. */
export const GIF = "[GIF]";

export const isGif = ({ content }: Pick<Message, "content">) => content === GIF;
