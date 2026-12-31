import type {
  ListEntry,
  SendResult,
  extractThread,
  parseProfileText,
} from "../tinder";
import type { Site } from "./sites";

export type { ListEntry, SendResult };

/** Messages of the open thread, oldest first. */
export type Thread = ReturnType<typeof extractThread>;
/** Fields read from the user's own profile page. */
export type ParsedProfile = ReturnType<typeof parseProfileText>;

/** A dating site YOVLO runs on. */
export type PlatformId = "tinder";

/**
 * Everything site-specific behind one object: URLs, reading the DOM,
 * sending. Adding a site is one module implementing this.
 */
export interface Platform extends Site {
  // URL match
  /** Is this URL one of the site's pages? */
  matches: (url?: string) => boolean;
  isConversationPage: (url: string) => boolean;
  isOwnProfilePage: (url: string) => boolean;
  /** Login page shown? null on a neutral page (leave the flag alone). */
  loggedOutState: (doc: Document) => boolean | null;
  /** Match id from a thread URL ("" when not a thread). */
  matchId: (url: string) => string;
  /** Site paths the panel opens. */
  paths: {
    recs: string;
    profile: string;
    thread: (matchId: string) => string;
  };

  // Match list and open thread
  readMatchList: (doc: Document) => ListEntry[];
  currentMatchName: (doc: Document) => string;
  extractThread: (doc: Document) => Thread;
  /** Theirs, when the open chat shows their profile and it says so. */
  genderOf: (doc: Document) => "woman" | "man" | undefined;

  // Send
  composerValue: (doc: Document) => string | null;
  sendIntoComposer: (
    doc: Document,
    text: string,
    mayClick?: () => boolean,
    onClick?: () => void,
    lastCheck?: () => Promise<boolean>,
  ) => Promise<SendResult>;

  parseProfileText: (text: string) => ParsedProfile;
}
