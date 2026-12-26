/**
 * The picks auto-swipe used. Nothing reads them any more: they stay in the
 * saved settings, and so in the export, until the release after this one.
 */

export interface Preferences {
  /** Narrower than Tinder's range; unset = Tinder's range. */
  ageMin?: number;
  ageMax?: number;
  /** Skip people who want something else (e.g. friends only). */
  sameGoal: boolean;
  smoking: "any" | "no";
  drinking: "any" | "light";
  kids: "any" | "wants" | "noKids";
  /** Skip empty profiles (no bio, no prompts). */
  needsBio: boolean;
  /** Only people with Tinder's photo-verified badge. */
  verifiedOnly: boolean;
  /** Only people Tinder shows as "Recently Active" (real, reachable). */
  activeOnly: boolean;
}

export const DEFAULT_PREFS: Preferences = {
  sameGoal: false,
  smoking: "any",
  drinking: "any",
  kids: "any",
  needsBio: false,
  verifiedOnly: false,
  activeOnly: false,
};
