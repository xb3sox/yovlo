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
/** Persian ye and ke, which Arabic keyboards don't type; Urdu adds more. */
const PERSIAN = /[یک]/;
const URDU = /[ٹڈڑےں]/;
const ARABIC_ONLY = /[يكةى]/;
const VIETNAMESE = /[đơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/gi;

/** Everyday words, without the ones English, Spanish or names share. */
const WORDS: Array<[string, Set<string>]> = Object.entries({
  fr: "je c'est cest j'ai jai t'es suis moi toi avec pour mais une des ce soir oui très bien aussi quoi fais fait vous nous est pas tout coucou salut merci mon et qui trop demain plus dans sur ça j'aime t'as sais veux aujourd'hui",
  de: "ich du nicht und ist das ein eine bin bist mir mich dir auch aber wie geht's gehts heute morgen ja mit auf noch schon habe hab hast gerade sehr nur wir nach dann wenn mein dein kein für zum klingt gut gerne",
  pt: "você vc não nao eu tá sim oi tudo bem uma muito também tambem estou tô com isso hoje obrigado obrigada minha meu fazendo vendo gosto legal kkk kkkk pra agora um filme são então",
  it: "ciao sono non che sto sei anche con il mio mia di per cosa bene grazie molto più questo stasera domani ho hai tutto della gatto guardando perché sì ma allora quando",
  nl: "ik je niet een het van jij wat hoe gaat ook maar leuk wel nog met heb goed vandaag morgen lekker dat zo mijn voor kijk doe je",
  tr: "sen bir çok ve için iyi merhaba selam değil var yok evet hayır gibi bugün akşam yapıyorsun şimdi da nasılsın ben evdeyim seni bana çünkü",
  pl: "nie jest co jak się sie dziś dzis tak czy mam jestem ale bardzo tylko cześć czesc dobrze może moze też już juz mnie dla",
  sv: "jag och inte är det att vad hur med som bra idag på också ocksa mig dig hej har skulle kanske lite varit",
  id: "aku kamu tidak gak nggak yang dan ini itu apa lagi sudah udah bisa juga sama dengan banget halo kabar banyak mau",
  ms: "saya awak tak nak boleh dengan ini itu apa macam sangat dah khabar buat sudah juga dan banyak",
  fil: "ako ikaw ang mga hindi oo naman lang po kumusta kamusta mo ko kasi ano ka ng sa na din gusto",
}).map(([language, words]) => [language, new Set(words.split(" "))]);

/** The language whose alphabet the text is written in, for most of it. */
const byAlphabet = (text: string): string | undefined => {
  if (!ARABIC_ONLY.test(text)) {
    if (URDU.test(text)) return "ur";
    if (PERSIAN.test(text)) return "fa";
  }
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

/** The language that fits best, and how many of its words say so. */
export const bestOther = (
  text: string,
): { language: string; count: number } | undefined => {
  const language = byAlphabet(text);
  if (language) return { language, count: Number.POSITIVE_INFINITY };
  const said = new Set(
    text
      .toLowerCase()
      .replaceAll("’", "'")
      .match(/[\p{L}']+/gu),
  );
  return WORDS.map(([other, known]) => ({
    language: other,
    count: [...said].filter((word) => known.has(word)).length,
  })).reduce((best, next) => (next.count > best.count ? next : best));
};
