import {
  composerValue,
  currentMatchName,
  extractThread,
  genderOf,
  isConversationPage,
  isOwnProfilePage,
  loggedOutState,
  parseProfileText,
  readMatchList,
  sendIntoComposer,
  tinderMatchId,
} from "../tinder";
import { SITES } from "./sites";

import type { Platform } from "./types";

const TINDER_URL = /^https:\/\/([\w-]+\.)?tinder\.com\//;

export const tinder: Platform = {
  ...SITES.tinder,

  matches: (url) => TINDER_URL.test(url ?? ""),
  isConversationPage,
  isOwnProfilePage,
  loggedOutState: (doc) => loggedOutState(doc),
  matchId: tinderMatchId,
  // Tinder web has no bare /app/messages page: chats live in the side list.
  paths: {
    recs: "/app/recs",
    profile: "/app/profile",
    thread: (matchId) => `/app/messages/${matchId}`,
  },

  readMatchList,
  currentMatchName,
  extractThread,
  genderOf,

  composerValue,
  sendIntoComposer,

  parseProfileText,
};
