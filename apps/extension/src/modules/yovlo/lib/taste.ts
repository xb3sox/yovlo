/**
 * "My type" for Like people: what the user almost always passes on, learned
 * from their own swipes while they have it picked. Only counts of Tinder's own
 * words on a profile (goal, lifestyle, interests), on this device. Never
 * photos, looks, names or a bio, and nothing about faith, politics, origin,
 * orientation or health.
 */

/** In Tinder's words, as the profile shows it: "Smoking: Smoker", "Coffee". */
export type Trait = string;

export interface TraitCount {
  like: number;
  pass: number;
}

export interface Taste {
  counts: Record<Trait, TraitCount>;
  /** The user's own swipes that taught something: YOVLO's likes never count. */
  swipes: number;
  likes: number;
}

export const EMPTY_TASTE: Taste = { counts: {}, swipes: 0, likes: 0 };

/** What the old auto-swipe learned (it had `hidden`) is not part of My type. */
export const tasteOf = (saved: Taste): Taste =>
  "hidden" in saved ? EMPTY_TASTE : saved;

/**
 * Tinder's own headings. English from live recon (2026-11); Spanish and Arabic
 * are best-effort: a miss only means nothing is learned.
 */
const GOAL = /^(?:looking for|busco|[أا]بحث عن)$/i;
const INTERESTS = /^(?:interests|intereses|الاهتمامات|اهتماماتي)$/i;
const LIFESTYLE =
  /^(?:workout|pets|drinking|smoking|social media|sleeping habits|education|family plans|communication style|love style|التدخين|الشرب)$/i;
const BIO = /^(?:about me|sobre m[ií]|نبذة عني|عني)$/i;
/** Distance, height and the like: the first of Tinder's parts after a bio. */
const ESSENTIALS = /^(?:essentials|(?:lo )?esencial(?:es)?|الأساسيات)$/i;
/**
 * Lines that end a list: other headings, a question they answered ("I geek out
 * on…"), and the buttons with a name in them.
 */
const END =
  /^(?:.*(?:…|\.{3})|about me|essentials|basics|lifestyle|my anthem|my top artists|going out|nope|like|super like|hide|back|open profile|(?:view all|share|block|report|compartir|bloquear|reportar|denunciar)\b.*|(?:مشاركة|حظر|الإبلاغ|نبذة|نمط|الأساسيات).*)$/i;

/** Tinder's interests and causes that say something about a protected trait. */
const SENSITIVE =
  /relig|faith|spirit|church|g[oó]spel|mosque|bible|quran|pray|christ|catholic|islam|muslim|jew|hindu|buddh|atheis|ramadan|halal|kosher|politic|\bvot|activis|rights|equal|inclusi|feminis|empower|pride|lgbt|queer|\bgay\b|lesbian|\btrans|\bdrag\b|black|asian|\blatin|\barab|africa|indigen|mental|disab|autis|\badhd\b|therap|iglesia|biblia|pol[ií]tic|derechos|igualdad|orgullo|salud|discapac|دين|[إا]سلام|مسلم|مسيح|كنيس|مسجد|قر[آا]ن|صلا|رمضان|روحاني|سياس|ناشط|حقوق|مساوا|نسوي|مثلي|الصحة|صحة نفسية|[إا]عاق|قبيل/i;

const linesOf = (text: string) =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

/** Tinder's own short words: no number, and nobody's name. */
const isWords = (line: string, name: string, words: number) =>
  line.length <= 40 &&
  line.split(/\s+/).length <= words &&
  /\p{L}{2}/u.test(line) &&
  !/\p{Nd}/u.test(line) &&
  !(name && line.toLowerCase().includes(name));

const isHeading = (line: string) =>
  [GOAL, INTERESTS, LIFESTYLE, END].some((heading) => heading.test(line));

/**
 * Without what the person wrote themselves: any line of it can read like a
 * heading. Tinder's own parts go on at its Essentials, the last ones. With
 * none it isn't clear where a bio ends, so nothing is read.
 */
const withoutBio = (lines: string[]) => {
  const own = lines.findLastIndex((line) => ESSENTIALS.test(line));
  const bio = lines.findIndex((line) => BIO.test(line));
  if (own < 0) return [];
  if (bio < 0) return lines;
  return [...lines.slice(0, bio), ...(bio < own ? lines.slice(own) : [])];
};

/** What a profile's text says that can be counted; nothing for a closed card. */
export const cardTraits = (text: string): Trait[] => {
  const lines = withoutBio(linesOf(text));
  const name = (lines[0] ?? "").replace(/[\s\p{Nd}]+$/u, "").toLowerCase();

  const answers = lines.flatMap((label, at) => {
    if (!GOAL.test(label) && !LIFESTYLE.test(label)) return [];
    // An emoji line can sit in between.
    const answer = lines
      .slice(at + 1, at + 3)
      .find((line) => /\p{L}{2}/u.test(line));
    return answer && !isHeading(answer) && isWords(answer, name, 7)
      ? [`${label}: ${answer}`]
      : [];
  });

  const from = lines.findIndex((line) => INTERESTS.test(line)) + 1;
  const list = from ? lines.slice(from, from + 12) : [];
  const end = list.findIndex(
    (line) => isHeading(line) || !isWords(line, name, 4),
  );
  const interests = list.slice(0, end < 0 ? undefined : end);
  return [...new Set([...answers, ...interests])].filter(
    (trait) => !SENSITIVE.test(trait),
  );
};

/** Most traits kept; the least seen go first. */
const MAX_TRAITS = 400;

const countOf = (counts: Taste["counts"], trait: Trait) =>
  (Object.hasOwn(counts, trait) && counts[trait]) || { like: 0, pass: 0 };

/** Adds one of the user's own swipes. One with nothing to read teaches nothing. */
export const learnSwipe = (
  taste: Taste,
  traits: Trait[],
  isLike: boolean,
): Taste => {
  if (!traits.length) return taste;
  const counts = { ...taste.counts };
  for (const trait of traits) {
    const { like, pass } = countOf(counts, trait);
    counts[trait] = isLike
      ? { like: like + 1, pass }
      : { like, pass: pass + 1 };
  }
  const kept = Object.entries(counts)
    .toSorted(([, a], [, b]) => b.like + b.pass - (a.like + a.pass))
    .slice(0, MAX_TRAITS);
  return {
    counts: Object.fromEntries(kept),
    swipes: taste.swipes + 1,
    likes: taste.likes + (isLike ? 1 : 0),
  };
};

/** Own swipes before YOVLO passes on anyone: too few to show what is usual. */
export const TASTE_READY = 20;
/** Seen less often than this, a trait says nothing. */
const MIN_SEEN = 4;
/** Liked in fewer than one in five of the people who had it... */
const RARELY = 0.2;
/**
 * ...and so rarely for how often they like people that it is no accident. One
 * limit for all traits together: among hundreds, one looks like it by luck.
 */
const BY_CHANCE = 0.05;

/** How likely `like` or fewer of `seen` people are at the user's usual rate. */
const chanceOf = (like: number, seen: number, usual: number) => {
  let one = (1 - usual) ** seen;
  let sum = one;
  for (let k = 1; k <= like; k++) {
    one *= ((seen - k + 1) / k) * (usual / (1 - usual));
    sum += one;
  }
  return sum;
};

/** What the user almost always passes on, most often first. Unsure is a like. */
export const passesOn = ({ counts, swipes, likes }: Taste): Trait[] => {
  if (swipes < TASTE_READY) return [];
  // Smoothed: someone who likes everybody has a usual rate below one.
  const usual = (likes + 1) / (swipes + 2);
  const known = Object.entries(counts).filter(
    ([, { like, pass }]) => like + pass >= MIN_SEEN,
  );
  return known
    .filter(([, { like, pass }]) => {
      const seen = like + pass;
      return (
        like / seen < RARELY &&
        chanceOf(like, seen, usual) < BY_CHANCE / known.length
      );
    })
    .toSorted(([, a], [, b]) => b.pass - a.pass)
    .map(([trait]) => trait);
};

/** What makes this profile not the user's type; null when nothing clearly does. */
export const notMyType = (traits: Trait[], taste: Taste): Trait | null =>
  passesOn(taste).find((trait) => traits.includes(trait)) ?? null;
