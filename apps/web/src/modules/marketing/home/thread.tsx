"use client";

import { useEffect, useRef, useState } from "react";

import s from "./home.module.css";
import { planThread } from "./thread-path";

import type { ThreadKind, ThreadPlan } from "./thread-path";
import type { CSSProperties } from "react";

const TALL = "(max-width: 900px), (max-aspect-ratio: 9/10)";

/** The share of the path that is behind the people. */
const shareAt = (path: SVGPathElement, [x, y]: readonly [number, number]) => {
  const total = path.getTotalLength();
  let share = 0.8;
  let best = Infinity;
  for (let i = 100; i <= 200; i++) {
    const point = path.getPointAtLength((total * i) / 200);
    const far = Math.hypot(point.x - x, point.y - y);
    if (far < best) [best, share] = [far, i / 200];
  }
  return share;
};

/**
 * Measures the bubble it sits in and draws the page's line through it. The
 * drawing itself is CSS: on a timer in the hero, with the scroll below.
 */
export const Thread = ({ kind }: { kind: ThreadKind }) => {
  const ref = useRef<SVGSVGElement>(null);
  const [plan, setPlan] = useState<ThreadPlan>();
  const [over, setOver] = useState(0.8);

  useEffect(() => {
    const host = ref.current?.parentElement;
    if (!host) return;
    const tall = window.matchMedia(TALL);
    const draw = () => setPlan(planThread(kind, host, tall.matches));
    // Fires once at the start, then on every change of size, fonts included.
    const observer = new ResizeObserver(draw);
    observer.observe(host);
    return () => observer.disconnect();
  }, [kind]);

  useEffect(() => {
    const path = ref.current?.querySelector("path");
    if (path && plan?.cross) setOver(shareAt(path, plan.cross));
  }, [plan]);

  const style = {
    "--over": over,
    "--draw-to": plan?.end ? `${plan.end + 180}px` : "100%",
  } as CSSProperties;

  return (
    <>
      <svg
        ref={ref}
        data-part="thread"
        data-kind={kind}
        aria-hidden="true"
        className={s.thread}
        style={style}
      >
        <path pathLength={1} d={plan?.main} />
      </svg>
      {kind === "hero" && (
        <svg
          data-kind="over"
          aria-hidden="true"
          className={s.thread}
          style={style}
        >
          <path pathLength={1} d={plan?.main} />
          <path data-out pathLength={1} d={plan?.out} />
        </svg>
      )}
    </>
  );
};
