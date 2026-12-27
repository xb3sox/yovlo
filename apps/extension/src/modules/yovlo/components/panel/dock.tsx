import { cn } from "@workspace/ui";
import { Icons } from "@workspace/ui-web/icons";

import { useAiNeed } from "~/modules/yovlo/lib/ai-need";
import { useAutomation, useSettings, useT } from "~/modules/yovlo/lib/hooks";
import { isAllOff, sendsReplies } from "~/modules/yovlo/lib/storage";

import { Tile, useNav } from "./kit";
import { useAutoStop } from "./notices";
import { PauseButton, useHold } from "./pause";

/** What YOVLO does by itself right now, in two short lines. */
const useAutopilotLine = () => {
  const { t } = useT();
  const settings = useSettings();
  const { paused } = useAutomation();
  const { canSendAlone } = useAiNeed();
  const isStopped = useAutoStop() !== null;
  if (paused)
    return {
      isOn: false,
      title: t("status.paused"),
      line: t("status.pausedLine"),
    };

  const likes = !isStopped && settings.actions.like === "auto";
  const wantsReplies = !isStopped && sendsReplies(settings);
  // Nothing goes out without an AI, so it isn't on either.
  const replies = wantsReplies && canSendAlone;
  return {
    isOn: likes || replies,
    title: t(likes || replies ? "autopilot.on" : "autopilot.off"),
    line: t(
      likes
        ? replies
          ? "autopilot.both"
          : "autopilot.likes"
        : replies
          ? "autopilot.replies"
          : wantsReplies
            ? "autopilot.needsAi"
            : isAllOff(settings.actions)
              ? "autopilot.nothing"
              : "autopilot.draftsOnly",
    ),
  };
};

/** Always on Chats: how much runs by itself, the way to change it, and Pause. */
export const Dock = () => {
  const nav = useNav();
  const { isOn, title, line } = useAutopilotLine();
  const isHolding = useHold() !== null;
  return (
    <section
      data-dock
      className={cn(
        "bg-card shadow-soft flex min-h-16 items-center gap-2 rounded-3xl p-2",
        // The breathing edge, like on the Tinder tab: YOVLO acts by itself.
        isOn && "yovlo-live",
      )}
    >
      <button
        type="button"
        onClick={() => nav.open({ screen: "autopilot" })}
        className="hover:bg-muted flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-2xl px-2 py-1 text-start transition-colors"
      >
        <Tile>
          <Icons.Zap />
        </Tile>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-sm font-semibold">{title}</span>
          <span className="text-muted-foreground text-xs">{line}</span>
        </span>
      </button>
      {/* The message about to go out has its own Pause. */}
      {isHolding ? null : <PauseButton from="chats" />}
    </section>
  );
};
