import { cn } from "@workspace/ui";
import { Button } from "@workspace/ui-web/button";
import { Icons } from "@workspace/ui-web/icons";

import { AUTO_HOLD_MS } from "~/modules/yovlo/lib/auto-draft";
import { useConversations, useT } from "~/modules/yovlo/lib/hooks";
import { outboxOp } from "~/modules/yovlo/lib/outbox";

import { PauseButton, useHold } from "./pause";

import type { AutoHold } from "~/modules/yovlo/lib/storage";

/**
 * Autopilot's next message, a few seconds before the Tinder tab types it:
 * Cancel keeps it as a draft for the user to send (or not).
 */
export const AutoHoldBar = ({
  isHome,
}: {
  /** The dock on home shows the card. */
  isHome: boolean;
}) => {
  const { t } = useT();
  const held = useHold();

  return (
    <>
      {/* Always mounted, so screen readers announce the text when it
          appears; the ticking count below is for sighted users only. */}
      <p role="status" className="sr-only">
        {held ? t("chat.autoHold.label") : ""}
      </p>
      {held && !isHome ? <HoldCard {...held} className="mb-4" /> : null}
    </>
  );
};

export const HoldCard = ({
  hold,
  left,
  className,
  onKept,
}: {
  hold: AutoHold;
  left: number;
  className?: string;
  /** Cancelled in time: it stays a draft. */
  onKept?: (name: string) => void;
}) => {
  const { t } = useT();
  const name =
    useConversations().find((c) => c.matchId === hold.matchId)?.name ?? "";
  const share = Math.min(1, left / (AUTO_HOLD_MS / 1000));
  return (
    <section
      aria-label={t("chat.autoHold.label")}
      className={cn(
        "bg-card shadow-float flex flex-col gap-3 overflow-hidden rounded-3xl p-4",
        className,
      )}
    >
      <div aria-hidden className="flex items-center gap-3">
        <span className="bg-muted text-foreground flex size-9 shrink-0 items-center justify-center rounded-full">
          <Icons.Clock className="size-4" />
        </span>
        <span className="min-w-0 flex-1 text-sm font-semibold">
          {t("chat.autoHold.title", { name, seconds: left })}
        </span>
      </div>
      {/* Time left as a bar that empties; words above say the same. */}
      <span aria-hidden className="bg-muted h-1 overflow-hidden rounded-full">
        <span
          className="bg-primary block h-full origin-left transition-transform duration-300 ease-linear motion-reduce:transition-none rtl:origin-right"
          style={{ transform: `scaleX(${share})` }}
        />
      </span>
      <p
        dir="auto"
        className="bg-draft text-draft-foreground rounded-2xl rounded-ee-md px-3 py-2 text-sm break-words"
      >
        {hold.text}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          className="h-auto min-h-11 flex-1 whitespace-normal"
          onClick={async () => {
            if (await outboxOp({ kind: "keep", ref: hold })) onKept?.(name);
          }}
        >
          <Icons.X /> {t("chat.autoHold.cancel")}
        </Button>
        <PauseButton from="chats" />
      </div>
    </section>
  );
};
