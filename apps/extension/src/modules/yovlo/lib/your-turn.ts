import { detectFlags } from "./analyze";

import type { Conversation, Hold } from "./storage";

/** Why Autopilot leaves a chat to the user (`chat.yourTurn.<reason>`). */
export type YourTurn = "stop" | "personal";

/** They want no more messages. Unclear cases count: waiting costs one tap. */
const STOP = [
  // Not "don't stop texting me", "I can't stop talking to you" or "why did
  // you stop texting me".
  /(?<!\b(?:don'?t|do not|didn'?t|doesn'?t|can'?t|can ?not|won'?t|couldn'?t|wouldn'?t|never|not|did (?:you|u)|when (?:you|u)) )\b(?:stop|quit) (?:messag|text|contact|writ|talk)ing\b/i,
  /\b(?:you|u) (?:don'?t|do not|won'?t) (?:stop|quit) (?:messag|text|contact|writ)ing\b/i,
  // "You don't text me anymore" is a complaint.
  /(?<!\b(?:you|u|they|people|guys) )\b(?:don'?t|do not) (?:message|text|contact|write(?: to)?) me\b/i,
  /\btold (?:you|u) (?:not to|don'?t|do not) (?:message|text|contact|write)\b/i,
  /\bleave me alone\b/i,
  // "Not interested in football" is small talk.
  /\bnot interested\b(?!\s+in\b(?!\s+(?:you|this|dating|talking|chatting)\b))/i,
  /(?<!\p{L})(?:(?<!(?:no|nunca|me) )deja de (?:escribir|hablar)|no me (?:escribas|hables|interesas?)|d[eé]jame en paz|no estoy interesad[oa])(?!\p{L})/iu,
  /(?<!\p{L})لا (?:تراسل|ترسل|تكلمني|تكلميني|تتواصل)/u,
  /(?<!\p{L})(?:مو|مش|غير|ماني) مهتم(?:[هةا]|ين)?(?!\p{L})(?!\s+ب(?!ك|التعارف))/u,
  /(?<!\p{L})ما (?:ابي|ابغى|ابغي|اريد|بدي) (?:اكمل|نكمل|اتكلم(?!\s+عن)|اكلمك|اتواصل)/u,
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

/** Hamza forms are typed or left out at will, and phones curl apostrophes. */
const plain = (text: string) =>
  text.replace(/[أإآ]/g, "ا").replace(/[’‘]/g, "'");

const says = (rules: RegExp[], text: string) =>
  rules.some((rule) => rule.test(plain(text)));

type Thread = Pick<Conversation, "messages" | "preview" | "held">;

/** What is known of the chat: a never-opened one has only its list line. */
const linesOf = ({ messages, preview }: Thread) =>
  messages.length || !preview ? messages : [preview];

/**
 * What holds this chat for good. Read from the messages each time, so a chat
 * saved by an older version counts too. Whoever drops a message saves this
 * as `held` first.
 */
export const holdsOf = (c: Thread): Hold[] | undefined => {
  const theirs = linesOf(c).filter((m) => m.role === "them");
  const holds = new Set(c.held);
  if (theirs.some((m) => detectFlags(m.content).includes("underage")))
    holds.add("underage");
  if (theirs.some((m) => says(STOP, m.content))) holds.add("stop");
  return holds.size ? [...holds] : undefined;
};

export const isUnderage = (c: Thread) =>
  Boolean(holdsOf(c)?.includes("underage"));

/**
 * A chat YOVLO must not answer by itself. A request to stop holds for good;
 * the rest only until the user has answered it.
 */
export const yourTurn = (c: Thread): YourTurn | null => {
  if (holdsOf(c)?.includes("stop")) return "stop";
  const lines = linesOf(c);
  const unanswered = lines.slice(
    lines.findLastIndex((m) => m.role === "me") + 1,
  );
  return unanswered.some((m) => m.role === "them" && says(PERSONAL, m.content))
    ? "personal"
    : null;
};

/** Nothing is drafted or sent by itself here. */
export const isHandsOff = (c: Thread) => isUnderage(c) || yourTurn(c) !== null;
