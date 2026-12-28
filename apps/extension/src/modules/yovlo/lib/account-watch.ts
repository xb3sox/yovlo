import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";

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
