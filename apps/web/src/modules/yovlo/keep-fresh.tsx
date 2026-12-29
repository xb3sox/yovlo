"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

const CHECK_MS = 10_000;

/**
 * The extension syncs behind this page's back: read again when the user comes
 * back to it and, until it is linked, every few seconds while it is in view.
 */
export const KeepFresh = ({ isLinked }: { isLinked: boolean }) => {
  const router = useRouter();

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    document.addEventListener("visibilitychange", refresh);
    // The side panel takes the focus without hiding the page.
    window.addEventListener("focus", refresh);
    const timer = isLinked ? undefined : setInterval(refresh, CHECK_MS);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
      clearInterval(timer);
    };
  }, [isLinked, router]);

  return null;
};
