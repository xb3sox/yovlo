"use client";

import dynamic from "next/dynamic";

// c15t (runtime, banner and dialog) loads after hydration, off the
// first-load bundle. Client-only: c15t renders a divergent tree
// server-side (React #418). Consumers read `~/lib/consent/store`.
// A blocked or dropped file leaves the page working, with nothing allowed.
export const ConsentLazy = dynamic(
  () => import("./consent-root").catch(() => () => null),
  { ssr: false },
);
