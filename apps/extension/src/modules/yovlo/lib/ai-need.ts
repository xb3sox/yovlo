import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { createContext, useContext, useMemo } from "react";

import {
  useCloudAi,
  useCloudConsent,
  useFreeConsent,
  useSettings,
} from "./hooks";
import { isArabicChat } from "./language";
import {
  builtinStatus,
  chainOf,
  cloudAllowed,
  isOllamaSetUp,
  isSetUp,
} from "./llm";

import type { useAccount } from "./account";
import type { BuiltinStatus } from "./llm";
import type { Conversation, Settings } from "./storage";

/**
 * What someone without a working AI has to do before YOVLO can draft:
 * - downloading: the browser is still getting its AI: only wait
 * - connect: nothing is set up
 * - signIn: the same, signed out: an account has free drafts
 * - cloudOff: YOVLO Cloud is there (a plan or free drafts), and not turned on
 * - freeUsed: the free drafts are all used
 * - paymentDue: the plan is there, and waits for a payment
 * - planEnded: the plan is over
 */
export type AiNeed =
  | "downloading"
  | "connect"
  | "signIn"
  | "cloudOff"
  | "freeUsed"
  | "paymentDue"
  | "planEnded";

export interface AiNeedInput {
  settings: Settings;
  /** The browser's own AI; null until it answered. */
  builtin: BuiltinStatus | null;
  account: {
    userId: string | null;
    isPending: boolean;
    /** The plan includes YOVLO Cloud. */
    cloudAi: boolean;
    hasOpenSubscription?: boolean;
    hasEndedPlan?: boolean;
    /** Free Cloud drafts left; null: none offered. */
    freeDrafts?: number | null;
  };
  /** The stored eligibility and opt-in: what drafting itself goes by. */
  cloudAi: boolean;
  consent: string | null;
  /** The opt-in that is only for free drafts. */
  freeConsent?: string | null;
}

/** The same for an Arabic chat, which the browser's AI doesn't write. */
export const forArabic = (input: AiNeedInput): AiNeedInput =>
  input.builtin === null ? input : { ...input, builtin: "unavailable" };

/** Drafts asked for by hand may use this account's free ones. */
const canUseFree = ({ account, consent, freeConsent }: AiNeedInput): boolean =>
  account.userId !== null &&
  !account.cloudAi &&
  !!account.freeDrafts &&
  (consent ?? freeConsent) === account.userId;

/** Autopilot can write: free drafts are only for the ones asked for. */
export const canSendAlone = (input: AiNeedInput): boolean =>
  input.builtin === null ||
  input.account.isPending ||
  readyAi({ ...input, account: { ...input.account, freeDrafts: null } }) !==
    undefined;

/** The AI a tap on Write would use, as far as anyone knows. */
const readyAi = (input: AiNeedInput) => {
  const { settings, builtin, account, cloudAi, consent } = input;
  // Another account's opt-in is dropped a moment after signing in.
  const isMine = account.userId === null || consent === account.userId;
  const allowed =
    (isMine && cloudAllowed(cloudAi, consent)) || canUseFree(input);
  return chainOf(settings, allowed).find((p) =>
    // These two are always tried, set up or not.
    p === "builtin"
      ? builtin === "available"
      : p === "ollama"
        ? isOllamaSetUp(settings)
        : isSetUp(p, settings, allowed),
  );
};

/** Free drafts left, when the next draft would take one. */
export const freeDraftsShown = (input: AiNeedInput): number | null =>
  canUseFree(input) && readyAi(input) === "cloud"
    ? (input.account.freeDrafts ?? null)
    : null;

/**
 * Opening a chat may start its draft: somebody can write it, and it takes no
 * free draft. With Cloud turned on, that is unknown until the account answers.
 */
export const canWriteOnOpen = (input: AiNeedInput): boolean =>
  aiNeed(input) === null &&
  freeDraftsShown(input) === null &&
  !(input.account.isPending && (input.consent ?? input.freeConsent));

/** The one place that decides it. null: an AI is set up, or nobody knows yet. */
export const aiNeed = (input: AiNeedInput): AiNeed | null => {
  const { settings, builtin, account, consent } = input;
  if (readyAi(input) || builtin === null || account.isPending) return null;

  // Unless Cloud is one tap away: then nobody has to wait.
  const hasCloud =
    account.cloudAi || !!account.freeDrafts || account.hasOpenSubscription;
  if (
    builtin === "downloading" &&
    !hasCloud &&
    chainOf(settings, false).includes("builtin")
  )
    return "downloading";

  // With one other AI picked, Cloud would not be tried.
  const usesCloud =
    settings.aiProvider === "auto" || settings.aiProvider === "cloud";
  if (!usesCloud) return "connect";
  if (account.userId === null) return "signIn";
  // Cloud is on and yet refused: why it did says more than a next step.
  if (account.cloudAi) return consent === account.userId ? null : "cloudOff";
  if (account.hasOpenSubscription) return "paymentDue";
  if (account.freeDrafts) return "cloudOff";
  if (account.hasEndedPlan) return "planEnded";
  return account.freeDrafts === 0 ? "freeUsed" : "connect";
};

/**
 * Auto also tries an Ollama nobody tested, and it may well be running: Write
 * stays next to the notice. Once it answers, it counts as set up.
 */
export const canTryAnyway = (settings: Settings, allowed: boolean): boolean =>
  chainOf(settings, allowed).includes("ollama");

export interface AiNeedState {
  need: AiNeed | null;
  /** A draft can still be asked for: something untested may answer. */
  canTry: boolean;
  /** Free drafts left, when the next draft would take one. */
  freeDrafts: number | null;
  /** An AI that may write without being asked is set up (or not known yet). */
  canSendAlone: boolean;
  /** Opening a chat may start its draft (`canWriteOnOpen`). */
  writesOnOpen: boolean;
  plusOnSale: boolean;
  /** The same, by the chat's language (`useAiNeed(c)`). */
  byChat?: {
    locale: Settings["locale"];
    arabic: AiNeedState;
    others: AiNeedState;
  };
  /** The browser's AI is there, but not for this chat: it is in Arabic. */
  skipsBrowser?: boolean;
}

/** Each side knows the other: one chat's screen leads on to the next. */
export const withArabic = (
  others: AiNeedState,
  arabic: AiNeedState,
  locale: Settings["locale"] = "en",
): AiNeedState => {
  const byChat = { locale, arabic: { ...arabic }, others: { ...others } };
  byChat.arabic.byChat = byChat;
  byChat.others.byChat = byChat;
  return byChat.others;
};

const stateOf = (input: AiNeedInput, plusOnSale: boolean): AiNeedState => ({
  need: aiNeed(input),
  canTry: canTryAnyway(
    input.settings,
    cloudAllowed(input.cloudAi, input.consent),
  ),
  freeDrafts: freeDraftsShown(input),
  canSendAlone: canSendAlone(input),
  writesOnOpen: canWriteOnOpen(input),
  plusOnSale,
});

/**
 * For the app shell. `screen` changes on navigation and asks the browser again,
 * only where a draft `canBeAsked`: Chromium can crash a page that asks while it
 * starts and is then reloaded.
 */
export const useAiNeedState = (
  account: ReturnType<typeof useAccount>,
  screen: string,
  canBeAsked: boolean,
): AiNeedState => {
  const settings = useSettings();
  const cloudAi = useCloudAi();
  const consent = useCloudConsent();
  const freeConsent = useFreeConsent();
  const { data: builtin = null } = useQuery({
    queryKey: ["yovlo", "builtin", screen],
    queryFn: builtinStatus,
    networkMode: "always",
    refetchInterval: ({ state }) =>
      state.data === "downloading" ? 5000 : false,
    enabled: canBeAsked,
    placeholderData: keepPreviousData,
  });

  const {
    isPending,
    cloudAi: hasPlan,
    hasOpenSubscription,
    hasEndedPlan,
    freeDrafts,
    plusOnSale,
  } = account;
  const userId = account.user?.id ?? null;
  return useMemo(() => {
    const input: AiNeedInput = {
      settings,
      builtin,
      account: {
        userId,
        isPending,
        cloudAi: hasPlan,
        hasOpenSubscription,
        hasEndedPlan,
        freeDrafts,
      },
      cloudAi,
      consent,
      freeConsent,
    };
    return withArabic(
      stateOf(input, plusOnSale),
      {
        ...stateOf(forArabic(input), plusOnSale),
        skipsBrowser:
          (builtin === "available" || builtin === "downloading") &&
          chainOf(settings, false).includes("builtin"),
      },
      settings.locale,
    );
  }, [
    settings,
    builtin,
    userId,
    isPending,
    hasPlan,
    hasOpenSubscription,
    hasEndedPlan,
    freeDrafts,
    plusOnSale,
    cloudAi,
    consent,
    freeConsent,
  ]);
};

/** Set once by the app shell, read wherever a draft can be asked for. */
export const AiNeedContext = createContext<AiNeedState>({
  need: null,
  canTry: false,
  freeDrafts: null,
  canSendAlone: true,
  writesOnOpen: true,
  plusOnSale: false,
});
/** `c`: for this chat, whose language decides who can write it. */
export const useAiNeed = (c?: Conversation): AiNeedState => {
  const state = useContext(AiNeedContext);
  const { byChat } = state;
  if (!c || !byChat) return state;
  return isArabicChat(c, byChat.locale) ? byChat.arabic : byChat.others;
};
