import { cn } from "@workspace/ui";

import s from "./home.module.css";

import type { ComponentProps } from "react";

export const Tail = () => (
  <svg
    data-part="tail"
    aria-hidden="true"
    className={s.tail}
    viewBox="0 0 120 72"
  >
    <path
      fill="currentColor"
      d="M30 0C31 30 20 54 1.5 68.5 46 72 95 48 116 0Z"
    />
  </svg>
);

/**
 * Every part of the story is a message: yours has its tail at the end side,
 * theirs at the start side.
 */
export const Scene = ({
  side,
  className,
  children,
  ...props
}: ComponentProps<"section"> & { side: "me" | "them" }) => (
  <section {...props} data-side={side} className={cn(s.scene, className)}>
    <div data-part="bubble" className={s.bubble}>
      {children}
      <Tail />
    </div>
  </section>
);
