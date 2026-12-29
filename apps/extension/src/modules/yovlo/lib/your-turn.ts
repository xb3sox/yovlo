import type { Conversation } from "./storage";

/** Why Autopilot leaves a chat to the user (`chat.yourTurn.<reason>`). */
export type YourTurn = "stop" | "personal";

/** They want no more messages. Unclear cases count: waiting costs one tap. */
const STOP = [
  /\b(?:stop|quit) (?:messag|text|contact|writ|talk)ing\b/i,
  /\b(?:don'?t|do not) (?:message|text|contact|write(?: to)?) me\b/i,
  /\bleave me alone\b/i,
  // "Not interested in football" is small talk.
  /\bnot interested\b(?!\s+in\b(?!\s+(?:you|this|dating|talking|chatting)\b))/i,
  /(?<!\p{L})(?:deja de (?:escribir|hablar)|no me (?:escribas|hables|interesas?)|d[eé]jame en paz|no estoy interesad[oa])(?!\p{L})/iu,
  /(?<!\p{L})لا (?:تراسل|ترسل|تكلمني|تكلميني|تتواصل)/u,
  /(?<!\p{L})(?:مو|مش|غير|ماني) مهتم/u,
  /(?<!\p{L})ما (?:ابي|ابغى|ابغي|اريد|بدي) (?:اكمل|نكمل|اتكلم|اكلمك|اتواصل)/u,
  /(?<!\p{L})(?:اتركني|اتركيني|ابعد عني|ابعدي عني)(?!\p{L})/u,
];

/** Asking who is writing, or bad news: only the user's own words will do. */
const PERSONAL = [
  /\b(?:are|r) (?:you|u) (?:an? |even |actually )*(?:real|bot|ai|human|robot)\b(?!\s+\w*ly\b)/i,
  /\bis this (?:an? |even )*(?:real|bot|ai|robot|automated)\b|\bchat ?gpt\b/i,
  /(?<!\p{L})eres (?:una? )?(?:bot|robot|real|ia|humano|humana)(?!\p{L})/iu,
  /(?<!\p{L})(?:بوت|روبوت|ذكاء اصطناعي|شات ?جي ?بي ?تي)(?!\p{L})/u,
  /\b(?:died|passed away|funeral|in (?:the )?hospital|at the hospital)\b/i,
  /(?<!\p{L})(?:توفى|توفي|توفت|توفيت|وفاة|عزاء|بالمستشفى|في المستشفى)(?!\p{L})/u,
  /(?<!\p{L})(?:muri[oó]|falleci[oó]|funeral|en el hospital)(?!\p{L})/iu,
];

/** Hamza forms are typed or left out at will. */
const plain = (text: string) => text.replace(/[أإآ]/g, "ا").replace(/’/g, "'");

const says = (rules: RegExp[], text: string) =>
  rules.some((rule) => rule.test(plain(text)));

/**
 * A chat Autopilot must not answer by itself. A request to stop holds for
 * good; the rest only until the user has answered it.
 */
export const yourTurn = ({
  messages,
}: Pick<Conversation, "messages">): YourTurn | null => {
  if (messages.some((m) => m.role === "them" && says(STOP, m.content)))
    return "stop";
  const unanswered = messages.slice(
    messages.findLastIndex((m) => m.role === "me") + 1,
  );
  return unanswered.some((m) => says(PERSONAL, m.content)) ? "personal" : null;
};
