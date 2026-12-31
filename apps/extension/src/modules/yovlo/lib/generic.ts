import type { Conversation } from "./storage";

/** Questions and praise that fit any chat with anybody. */
const STOCK = [
  /\bhow('?s| is| was| are| has)? (your|ur|the) (day|week|weekend|night|evening|morning)( been)?( going)?( so far)?\b/g,
  /\bhow('?s it going| are (you|u)|'?ve (you|u) been)( doing)?( today)?\b/g,
  /\bwhat('?s up|'?re (you|u) up to| are (you|u) (up to|doing)| (you|u) up to)( today| tonight| now)?\b/g,
  /\bany (fun )?plans( for| this)?( the)? ?(weekend|week|tonight|today)?\b/g,
  /\btell me (more|about yourself)( about (it|that|you|yourself))?\b/g,
  /\bthat('?s| is| sounds)( so| really| pretty)? (cool|nice|awesome|amazing|great|interesting|fun)\b/g,
  /(و)?(كيف|شلون|كيفه)( كان| صار)? ?(يومك|يومكم|حالك|الحال|اسبوعك|الويكند|ويكندك)/g,
  /(و)?(كيفك|شلونك|شخبارك|ازيك|عامل ايه|عامله ايه|لاباس عليك)( اليوم| الحين)?/g,
  /(و)?(وش|ايش|شو|شنو) (اخبارك|اخبار يومك|تسوي|تسوين|مسوي|مسويه|عندك|صار معك)( اليوم| الحين)?/g,
  /(و)?(وش|ايش|شو|شنو|ايه|ما) (الخطه|خططك|البرنامج)( (لل|ديال ال|ال)?(ويكند|اليوم))?/g,
  /(حدثني|حدثيني|كلمني|كلميني|قولي لي|قول لي) (عن نفسك|اكثر)/g,
] as const;

/** Reactions and joining words: nothing in them is about this chat. */
const FILLER = new Set(
  "gif ha haha hahaha lol lmao oh ooh ok okay wow omg yeah yes nice cool great awesome good fine hey hi hello well so and but then just really very btw you u i im me too same love that it is this true fair sounds هلا اهلا والله زين حلو حلوه جميل تمام طيب اوكي اي ايه نعم صح يعني طب عنجد بجد فعلا رهيب ممتاز و بس مساء صباح الخير النور الحمدلله انت انتي".split(
    " ",
  ),
);

const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[ً-ْـ]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/[^\p{L}\p{N}'\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

/** The words that are about something, once stock lines and filler are gone. */
export const ownWords = (text: string) =>
  STOCK.reduce((rest, line) => rest.replace(line, " "), plain(text))
    .split(/\s+/)
    .filter(
      (word) => word && !FILLER.has(word) && !/^(ه{2,}|(ha)+h?)$/.test(word),
    );

/**
 * A draft that would fit any chat ("haha nice, how was your day?") although
 * they said something, or that the user already sent here. Only the obvious
 * ones: a doubtful draft passes, the user reads it anyway.
 */
export const isGeneric = (
  text: string,
  { messages }: Pick<Conversation, "messages">,
): boolean => {
  const draft = plain(text);
  if (!draft) return false;
  if (messages.some((m) => m.role === "me" && plain(m.content) === draft))
    return true;
  const theirs = messages.findLast((m) => m.role === "them")?.content ?? "";
  // Small talk is answered with small talk.
  return ownWords(theirs).length > 0 && ownWords(text).length === 0;
};
