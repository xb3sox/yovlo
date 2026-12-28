import { useEffect, useState } from "react";

import { cn } from "@workspace/ui";
import { Icons } from "@workspace/ui-web/icons";

import { useAiNeed } from "~/modules/yovlo/lib/ai-need";
import {
  useActivity,
  useAutomation,
  useLikeState,
  useSettings,
  useT,
} from "~/modules/yovlo/lib/hooks";
import { likesToday } from "~/modules/yovlo/lib/likes";
import { isAllOff, sendsReplies } from "~/modules/yovlo/lib/storage";

import { HoldCard } from "./auto-hold";
import { Tile, useNav } from "./kit";
import { useAutoStop } from "./notices";
import { PauseButton, useHold } from "./pause";

/** What YOVLO does by itself right now, in two short lines. */
export const useAutopilotLine = () => {
  const { t } = useT();
  const settings = useSettings();
  const { paused } = useAutomation();
  const likeState = useLikeState();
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
          : "like.count"
        : replies
          ? "autopilot.replies"
          : wantsReplies
            ? "autopilot.needsAi"
            : isAllOff(settings.actions)
              ? "autopilot.nothing"
              : "autopilot.draftsOnly",
      { n: likesToday(likeState).likes, max: settings.likesPerDay },
    ),
  };
};

const FLASH_MS = 6000;

/** What just became of the message that was about to go out. */
const useOutcome = () => {
  const { t } = useT();
  const { paused } = useAutomation();
  const sent = useActivity().find(
    ({ kind, via }) =>
      via === "auto" && (kind === "sent" || kind === "followUp"),
  );
  const [kept, setKept] = useState<{ name: string; at: number }>();
  const [now, setNow] = useState(Date.now);
  const at = Math.max(sent?.at ?? 0, kept?.at ?? 0);
  useEffect(() => {
    const left = at + FLASH_MS - Date.now();
    if (left <= 0) return;
    const id = setTimeout(() => setNow(Date.now()), left);
    return () => clearTimeout(id);
  }, [at]);

  const isFresh = !paused && at > 0 && now < at + FLASH_MS;
  return {
    onKept: (name: string) => setKept({ name, at: Date.now() }),
    outcome: !isFresh
      ? null
      : sent?.at === at
        ? { isSent: true, text: t("chat.sentTo", { name: sent.name }) }
        : { isSent: false, text: t("chat.keptFor", { name: kept?.name }) },
  };
};

/** Always at the bottom of home: what runs by itself, the way to change it, and Pause. */
export const Dock = () => {
  const nav = useNav();
  const { isOn, title, line } = useAutopilotLine();
  const { outcome, onKept } = useOutcome();
  const held = useHold();
  return (
    // People scroll behind it, never cut by a line.
    <div className="from-background sticky bottom-0 z-10 -mx-4 mt-auto bg-linear-to-t from-60% to-transparent px-4 pt-6 pb-4">
      <p role="status" className="sr-only">
        {held ? "" : outcome?.text}
      </p>
      {held ? (
        <HoldCard {...held} onKept={onKept} />
      ) : (
        <section
          data-dock
          className={cn(
            "bg-card shadow-float flex min-h-16 items-center gap-2 rounded-3xl p-2",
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
              {!outcome ? (
                <Icons.Zap />
              ) : outcome.isSent ? (
                <Icons.Check />
              ) : (
                <Icons.Pencil />
              )}
            </Tile>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-sm font-semibold break-words">
                {outcome?.text ?? title}
              </span>
              {outcome ? null : (
                <span className="text-muted-foreground text-xs">{line}</span>
              )}
            </span>
          </button>
          <PauseButton from="chats" />
        </section>
      )}
    </div>
  );
};
