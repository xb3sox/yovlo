import { cn } from "@workspace/ui";
import { Icons } from "@workspace/ui-web/icons";

import { getTranslation } from "~/lib/i18n";

import type { ReactNode } from "react";

/**
 * Parts of the extension panel as it looks today (`apps/extension`,
 * `components/panel/kit.tsx`), drawn for the home page. Nothing here is a
 * control: every place that shows them says so in words.
 */
const tabs = [
  ["chats", Icons.MessagesSquare],
  ["dates", Icons.CalendarHeart],
] as const;

export const PanelTabs = async ({
  on,
  className,
}: {
  on?: (typeof tabs)[number][0];
  className?: string;
}) => {
  const { t } = await getTranslation({ ns: "extension" });
  const float = "bg-card shadow-float rounded-full";
  return (
    <div
      className={cn(
        "text-muted-foreground mt-auto flex shrink-0 justify-center gap-2.5 p-4 text-sm font-semibold",
        className,
      )}
    >
      <div className={cn(float, "flex p-1.5")}>
        {tabs.map(([tab, Icon]) => (
          <span
            key={tab}
            className={cn(
              "flex min-h-11 items-center gap-2 rounded-full px-4",
              tab === on && "bg-muted text-foreground",
            )}
          >
            <Icon className="size-5 shrink-0" />
            {t(`tab.${tab}`)}
          </span>
        ))}
      </div>
      <span
        className={cn(
          float,
          "text-foreground grid size-14 shrink-0 place-items-center",
        )}
      >
        <Icons.Search className="size-5" />
      </span>
    </div>
  );
};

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
