"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";

import type { ReactNode } from "react";

const WaitlistForm = dynamic(() =>
  import("~/modules/marketing/waitlist/form").then((m) => m.WaitlistForm),
);

/**
 * The email form loads its scripts when the reader comes near it. Until then,
 * and without JavaScript, the waitlist link stands in its place.
 */
export const JoinForm = ({ children }: { children: ReactNode }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [isNear, setIsNear] = useState(false);

  useEffect(() => {
    const spot = ref.current;
    if (!spot) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) setIsNear(true);
      },
      { rootMargin: "800px" },
    );
    observer.observe(spot);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} className="flex min-h-[132px] items-center sm:min-h-[84px]">
      {isNear ? <WaitlistForm /> : children}
    </div>
  );
};
