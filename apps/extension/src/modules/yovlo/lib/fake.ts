/** Spots a match's brand-new Tinder account, from the ids alone. */

const OBJECT_ID = /^[0-9a-f]{24}$/;

/**
 * When a match's Tinder account was made (ms), read from the match id: it
 * joins two 24-hex user ids, and an id's first 8 hex are its creation time.
 * The user's own id is the half every other match shares; with no other
 * match to compare, it can't tell (null).
 */
export const accountCreated = (
  matchId: string,
  allIds: string[],
): number | null => {
  const halves = [matchId.slice(0, 24), matchId.slice(24)];
  if (matchId.length !== 48 || !halves.every((h) => OBJECT_ID.test(h)))
    return null;
  const others = allIds.filter((id) => id !== matchId && id.length === 48);
  const own = others.length
    ? halves.find((h) => others.every((o) => o.includes(h)))
    : undefined;
  const theirs = halves.find((h) => h !== own);
  return own && theirs ? Number.parseInt(theirs.slice(0, 8), 16) * 1000 : null;
};

/** Under two weeks old: often a fake or a scammer's fresh account. */
export const NEW_ACCOUNT_DAYS = 14;

/** Whole days since an account was made. */
export const ageInDays = (created: number, now = Date.now()) =>
  Math.floor((now - created) / 86_400_000);
