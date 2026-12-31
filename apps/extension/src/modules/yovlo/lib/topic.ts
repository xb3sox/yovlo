import { ownWords } from "./generic";

import type { Conversation } from "./storage";

/** They say nothing about what a message is about. English and Arabic only. */
const COMMON = new Set(
  (
    "a an the of to in on at for from with about by as do does did don't didn't have has had be been was were are is am will would can could should must not no any every each other what what's which who when where why how there here than only also even still again back up down out off over into get got go going went come came make take say said tell told know think mean want need let see look time day today tonight now later before after maybe probably actually honestly pretty usually mostly your my our their his her its he she they them we us that these those one some more most much i'm i've i'd i'll it's that's there's let's you're you've you'd you'll we're they're he's she's isn't aren't wasn't can't won't doesn't" +
    " في من على علي عن الى الي مع هذا هذي هذه هاد هاي هدا ده دي دا هنا هناك كان كانت يكون صار اذا لو لما لان عشان علشان ولا او ان انه انها انا احنا هو هي هم كل كم شوي شي وش ايش شو شنو ليش ليه كيف متى متي وين فين مين اللي مو مش مب ما لا فيه فيها عندك لي لك له لها اكثر اكتر دايم دايما يمكن لازم قبل بعد الحين اليوم امس بكره بصراحه اكيد طبعا صدق اي غير الا اخر مره"
  ).split(" "),
);

/** "the coffee", "and coffee" and "coffees" are one word. */
const stem = (word: string) => {
  const bare = /\p{Script=Arabic}/u.test(word)
    ? word
        .replace(/^[وف]?(?:ال|بال|لل)(?=\p{L}{3})/u, "")
        .replace(/(?:ين|ها|ه|ي|ك)$/u, "")
    : word.replace(/'s$|(?<=\w{3})(?:ing|ed|es|s)$/, "");
  return bare.length > 2 ? bare : word;
};

/** What a text is about, word by word. */
const topicWords = (text: string) =>
  new Set(
    ownWords(text)
      .filter((word) => word.length > 1 && !COMMON.has(word))
      .map(stem),
  );

/**
 * The draft goes over what the user has just said or asked. Not when their
 * match brought those words back: then it answers them.
 */
export const isRepeat = (
  text: string,
  { messages }: Pick<Conversation, "messages">,
): boolean => {
  const said = messages.filter((m) => m.role === "me").slice(-3);
  const latest = messages.slice(
    messages.findLastIndex((m) => m.role === "me") + 1,
  );
  const wordsOf = (list: typeof messages) =>
    topicWords(list.map((m) => m.content).join("\n"));
  const mine = wordsOf(said);
  const theirs = wordsOf(latest);
  return (
    [...topicWords(text)].filter((word) => mine.has(word) && !theirs.has(word))
      .length >= 2
  );
};
