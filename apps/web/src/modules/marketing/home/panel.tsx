import { cn } from "@workspace/ui";
import { Icons } from "@workspace/ui-web/icons";

import type { ReactNode } from "react";

/**
 * Parts of the extension panel as it looks today (`apps/extension`,
 * `components/panel/kit.tsx`), drawn for the home page. Nothing here is a
 * control: every place that shows them says so in words.
 */
export const PanelAvatar = ({ children }: { children: ReactNode }) => (
  <span className="bg-theirs text-theirs-foreground grid size-10 shrink-0 place-items-center rounded-full text-sm font-bold">
    {children}
  </span>
);

/** The state in words, with its icon. Color never says it alone. */
export const StateLabel = ({
  icon: Icon,
  className,
  children,
}: {
  icon: typeof Icons.Pencil;
  className?: string;
  children: ReactNode;
}) => (
  <p
    className={cn(
      "flex items-center gap-1.5 text-[15px] leading-[22px] font-semibold",
      className,
    )}
  >
    <Icon aria-hidden="true" className="size-4 shrink-0" />
    {children}
  </p>
);
