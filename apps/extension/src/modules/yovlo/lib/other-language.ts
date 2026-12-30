/**
 * Languages beyond Arabic, English and Spanish, told by their alphabet or
 * their most common words. The browser's own detector needs far longer texts:
 * it was sure a French line was Romanian.
 */

/** Alphabets only one of the languages on offer uses. */
const ALPHABETS: Array<[string, RegExp]> = [
  ["ru", /\p{Script=Cyrillic}/gu],
  ["el", /\p{Script=Greek}/gu],
  ["he", /\p{Script=Hebrew}/gu],
  ["hi", /\p{Script=Devanagari}/gu],
  ["th", /\p{Script=Thai}/gu],
  ["ko", /\p{Script=Hangul}/gu],
  ["zh", /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu],
];
const KANA = /[\p{Script=Hiragana}\p{Script=Katakana}]/u;
const UKRAINIAN = /[іїєґ]/i;
/** Letters neither Arabic nor Persian has. */
const URDU = /[ٹڈڑےںہ]/g;
/** Persian letters. They don't tell alone: Arabs type them too ("شلونک"). */
export const PERSIAN = /[یکپچژگ]/;
/** Letters Persian and Urdu type another way. */
export const ARABIC_ONLY = /[يكةى]/;
const VIETNAMESE = /[đơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/gi;

/**
 * Everyday words. One that English or Spanish shares is fine only if their
 * lists in `language.ts` have it too: it then counts for both sides.
 */
const WORDS: Array<[string, Set<string>]> = Object.entries({
  fr: "je tu c'est cest j'ai jai t'es suis moi toi avec pour mais une des ce soir oui très bien aussi quoi fais fait vous nous est pas tout coucou salut merci mon et qui trop demain plus dans sur ça j'aime t'as sais veux aujourd'hui",
  de: "ich du nicht und ist das ein eine bin bist mir mich dir auch aber wie was war machst machen hast wo kommst geht geht's gehts heute morgen ja mit auf noch schon habe hab gerade sehr nur wir nach dann wenn mein dein kein für zum klingt gut gerne klar uns wochenende musik",
  pt: "você vc não nao eu tá está como sim oi tudo bem bom dia uma muito também tambem estou tô com isso hoje obrigado obrigada minha meu fazendo vendo gosto legal kkk kkkk pra agora um filme são então amanhã que tal te vamos algo",
  it: "ciao sono non come va sto sei anche con il mio per cosa bene grazie molto più questo stasera domani ho hai tutto della gatto guardando perché sì allora quando tu te lo",
  nl: "ik je niet een het van jij wat hoe was weekend gaat ook maar leuk wel nog met heb goed vandaag morgen lekker dat zo mijn voor kijk doe",
  tr: "sen bir çok ve için iyi merhaba selam değil var yok evet hayır gibi bugün akşam yapıyorsun şimdi da nasılsın ben evdeyim seni bana çünkü",
  pl: "nie jest co jak się sie dziś dzis tak czy mam jestem ale bardzo tylko cześć czesc dobrze może moze też już juz mnie dla",
  sv: "jag och inte är det att vad hur med som bra idag på också ocksa mig dig hej har skulle kanske lite varit",
  id: "aku kamu tidak gak nggak yang dan ini itu apa lagi sudah udah bisa juga sama dengan banget halo kabar banyak mau",
  ms: "saya awak tak nak boleh dengan ini itu apa macam sangat dah khabar buat sudah juga dan banyak",
  fil: "ako ikaw ang mga hindi oo naman lang po kumusta kamusta mo ko kasi ano ka ng sa na din gusto",
  fa: "خوبی چطوری کجایی کجا چیکار است هستی هستم امشب مرسی خیلی برای میشه نمیشه چطور دوست چرا دیگه الان",
}).map(([language, words]) => [language, new Set(words.split(" "))]);

const BEYOND_LATIN = /[\u0250-\uFFFF]/;

/** The language whose alphabet the text is written in, for most of it. */
const byAlphabet = (text: string): string | undefined => {
  if (!BEYOND_LATIN.test(text)) return undefined;
  if ((text.match(URDU)?.length ?? 0) > 1) return "ur";
  if ((text.match(VIETNAMESE)?.length ?? 0) > 1) return "vi";
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  // More than one letter, or "¯\\_(ツ)_/¯" would be Japanese.
  const found = ALPHABETS.find(([, alphabet]) => {
    const count = text.match(alphabet)?.length ?? 0;
    return count > 1 && count > letters / 2;
  })?.[0];
  if (found === "ru" && UKRAINIAN.test(text)) return "uk";
  return found === "zh" && KANA.test(text) ? "ja" : found;
};

/** How many of a language's words the text has; its alphabet settles it. */
export const wordsOf = (text: string, language: string): number =>
  byAlphabet(text) === language
    ? Number.POSITIVE_INFINITY
    : countIn(wordsIn(text), knownTo(language));

/**
 * The language that fits best, and how many of its words say so. Between two
 * alike, one the user writes.
 */
export const bestOther = (
  text: string,
  mine: readonly string[],
): { language: string; count: number } | undefined => {
  const language = byAlphabet(text);
  if (language) return { language, count: Number.POSITIVE_INFINITY };
  const said = wordsIn(text);
  let best: { language: string; count: number } | undefined;
  for (const [other, known] of WORDS) {
    const count = countIn(said, known);
    const top = best?.count ?? 0;
    if (count > top || (count > 0 && count === top && mine.includes(other)))
      best = { language: other, count };
  }
  return best;
};

const knownTo = (language: string) =>
  WORDS.find(([other]) => other === language)?.[1] ?? new Set<string>();

const wordsIn = (text: string) =>
  new Set(
    text
      .toLowerCase()
      .replaceAll("’", "'")
      .match(/[\p{L}']+/gu),
  );

const countIn = (said: Set<string>, known: Set<string>) => {
  let count = 0;
  for (const word of said) if (known.has(word)) count += 1;
  return count;
};
