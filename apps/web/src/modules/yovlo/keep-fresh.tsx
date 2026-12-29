"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

const CHECK_MS = 10_000;
/** A page left open stops asking: coming back to it still reads again. */
const CHECKS = 30;

/**
 * The extension syncs behind this page's back: read again when the user comes
 * back to it and, until it is linked, every few seconds for the first minutes.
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
    let checks = 0;
    const timer = isLinked
      ? undefined
      : setInterval(() => {
          refresh();
          checks += 1;
          if (checks === CHECKS) clearInterval(timer);
        }, CHECK_MS);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
      clearInterval(timer);
    };
  }, [isLinked, router]);

  return null;
};
