import { cn } from "@workspace/ui";

import type { ComponentProps } from "react";

/**
 * One idea of the home page, on the same lines as the header. Arabic is slow to
 * lay out, and nothing painted until the whole page was: there a section waits
 * until it is near the screen, and holds about its own height until then.
 */
export const HomeSection = ({
  className,
  ...props
}: ComponentProps<"section">) => (
  <section
    {...props}
    className={cn(
      "mx-auto w-full px-6 pb-[72px] sm:container md:pb-24 lg:pb-[120px] xl:max-w-[1280px] rtl:[contain-intrinsic-height:auto_800px] rtl:[content-visibility:auto]",
      className,
    )}
  />
);

export const HomeTitle = ({
  as: As = "h2",
  className,
  ...props
}: ComponentProps<"h2"> & { as?: "h1" | "h2" }) => (
  <As
    {...props}
    className={cn(
      "text-[clamp(33px,2vw+27px,56px)] leading-[1.06] font-[750] tracking-[-0.032em] text-balance rtl:leading-[1.3] rtl:tracking-normal",
      className,
    )}
  />
);

export const textLink =
  "focus-visible:ring-ring/50 inline-flex min-h-11 items-center rounded-sm font-bold underline decoration-1 underline-offset-4 outline-none hover:decoration-2 focus-visible:ring-[3px]";
