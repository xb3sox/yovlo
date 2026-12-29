/**
 * What auto-swipe learned from the user's own swipes. Nothing is learned any
 * more: the counts stay until the release after this one, shown in Settings,
 * in the export, and cleared by "Delete all data".
 */

/** "interest:coffee", "lookingFor:long-term partner", "workout:often"… */
export type Trait = string;

export interface TraitCount {
  like: number;
  pass: number;
}

export interface Taste {
  counts: Record<Trait, TraitCount>;
  /** The user's own swipes so far (auto-swipes never count). */
  swipes: number;
  likes: number;
  /** Traits the user told YOVLO to forget: never learned again. */
  hidden: Trait[];
}

export const EMPTY_TASTE: Taste = {
  counts: {},
  swipes: 0,
  likes: 0,
  hidden: [],
};
