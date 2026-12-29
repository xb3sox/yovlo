import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import { appConfig } from "~/config/app";
import { authClient } from "~/lib/auth";

/** One page load fires several tab events: one look for all of them. */
const SETTLE_MS = 500;
/** Clicking in and out of the panel asks no more often than this. */
const FOCUS_GAP_MS = 5000;

const isSite = (url?: string) =>
  !!url &&
  URL.canParse(url) &&
  new URL(url).origin === new URL(appConfig.url).origin;

const isDashboard = (url?: string) =>
  isSite(url) && /\/dashboard(\/|$)/.test(new URL(url ?? "").pathname);

/** The user's dashboard is the tab beside the panel. */
export const useDashboardOpen = () => {
  const [isOpen, setIsOpen] = useState(false);
  useEffect(() => {
    let isCurrent = true;
    const find = async () => {
      const [tab] = await chrome.tabs.query({
        active: true,
        currentWindow: true,
      });
      if (isCurrent) setIsOpen(isDashboard(tab?.url));
    };
    const look = () => void find().catch(() => undefined);
    look();
    chrome.tabs.onUpdated.addListener(look);
    chrome.tabs.onActivated.addListener(look);
    return () => {
      isCurrent = false;
      chrome.tabs.onUpdated.removeListener(look);
      chrome.tabs.onActivated.removeListener(look);
    };
  }, []);
  return isOpen;
};

/**
 * Signed in, signed out or paid on the site: the panel follows. It stays
 * visible beside the site, so looking again "when visible", as the sign-in
 * library and the plan query do, never happens here.
 */
export const useAccountWatch = () => {
  const { data, refetch } = authClient.useSession();
  const userId = data?.user.id ?? null;
  const queryClient = useQueryClient();
  // Read when needed: listening anew on each change would drop a look that is
  // already on its way, such as a sign-out right after a sign-in.
  const known = useRef({ userId, refetch });
  useEffect(() => {
    known.current = { userId, refetch };
  }, [userId, refetch]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let lookedAt = 0;
    let isCurrent = true;

    const look = async () => {
      lookedAt = Date.now();
      // Asked on the side: a refetch shows the loading state when signed out.
      const session = await authClient.getSession();
      if (!isCurrent) return;
      const { userId, refetch } = known.current;
      if ((session?.user.id ?? null) !== userId) await refetch();
      else if (userId)
        await queryClient.invalidateQueries({ queryKey: ["yovlo", "cloud"] });
    };
    const lookSoon = () => {
      clearTimeout(timer);
      // Offline: what the panel knew stays.
      timer = setTimeout(() => void look().catch(() => undefined), SETTLE_MS);
    };
    const onFocus = () => {
      if (Date.now() - lookedAt >= FOCUS_GAP_MS) lookSoon();
    };
    const onTab = (
      _id: number,
      change: { status?: string; url?: string },
      tab: { url?: string },
    ) => {
      if ((change.url || change.status === "complete") && isSite(tab.url))
        lookSoon();
    };

    window.addEventListener("focus", onFocus);
    chrome.tabs.onUpdated.addListener(onTab);
    return () => {
      isCurrent = false;
      clearTimeout(timer);
      window.removeEventListener("focus", onFocus);
      chrome.tabs.onUpdated.removeListener(onTab);
    };
  }, [queryClient]);
};
