import { useEffect, useState } from "react";

import { cn } from "@workspace/ui";
import { Button } from "@workspace/ui-web/button";
import { Icons } from "@workspace/ui-web/icons";

import { useAiNeed } from "~/modules/yovlo/lib/ai-need";
import { useYovloFlags } from "~/modules/yovlo/lib/flags";
import {
  useAiOk,
  useAutomation,
  useConversations,
  useCopilotNotice,
  useSavedSettings,
  useSettings,
  useSwipeNotice,
  useT,
  useTinderChanged,
  useTinderLoggedOut,
  useTinderOpen,
} from "~/modules/yovlo/lib/hooks";
import { outboxOp } from "~/modules/yovlo/lib/outbox";
import { useSendStates } from "~/modules/yovlo/lib/send-state";
import { isSlotUnsure } from "~/modules/yovlo/lib/sends";
import {
  hasAuto,
  hasAutoMessages,
  modeOf,
  storage,
} from "~/modules/yovlo/lib/storage";
import { setPaused } from "~/modules/yovlo/lib/telemetry";

import { AI_NEED_TEXT, AiNotice } from "./ai-notice";
import { AutoHoldBar, useHold } from "./auto-hold";
import { Card, HIT, useNav } from "./kit";
import { openChat } from "./shared";

import type { ReactNode } from "react";

/**
 * Longer than the canary's own check: a pause it is about to lift (left over
 * from an earlier page or tab) never flashes. Auto itself stops at once.
 */
const SHOW_AFTER_MS = 8000;

/** True once `on` has held for `ms` without a break. */
const useLasting = (on: boolean, ms: number) => {
  const [hasLasted, setHasLasted] = useState(false);
  useEffect(() => {
    if (!on) return;
    const timer = setTimeout(() => setHasLasted(true), ms);
    return () => {
      clearTimeout(timer);
      setHasLasted(false);
    };
  }, [on, ms]);
  return on && hasLasted;
};

/**
 * One notice at a time, safety first; the next shows when this one is solved.
 * 1 a message about to go out, 2 one that may be out, then what stops YOVLO.
 */
export const Notices = ({
  matchId,
  isHome,
}: {
  /** The chat that is open. */
  matchId?: string;
  /** On Chats: also how YOVLO is doing, not only what went wrong. */
  isHome: boolean;
}) => {
  const isHolding = useHold() !== null;
  const unsure = useUnsure(matchId);
  const status = useStatus(isHome, matchId !== undefined);

  return (
    <>
      <AutoHoldBar />
      {!isHolding && unsure ? <DeliveryCheck {...unsure} /> : null}
      {/* Always mounted, so screen readers announce the text when it appears. */}
      <div role="status">{isHolding || unsure ? null : status}</div>
      {isHome && !isHolding && !unsure && !status ? <AiProblem /> : null}
    </>
  );
};

/** Why nothing goes out by itself, whatever the user picked. */
const useAutoStop = () => {
  const { automation, region } = useYovloFlags();
  const { actions } = useSavedSettings();
  const hasChanged = useLasting(Boolean(useTinderChanged()), SHOW_AFTER_MS);
  if (region && !automation) return "off";
  return hasChanged && hasAuto(actions) ? "changed" : null;
};

/** Chats says Tinder is closed or signed out, with the button to open it. */
export const useAwayNotice = () => {
  const stop = useAutoStop();
  const { paused } = useAutomation();
  const isClosed = useTinderOpen() === false;
  const isLoggedOut = useTinderLoggedOut();
  if (stop || paused) return null;
  return isClosed ? "coaching" : isLoggedOut ? "loggedOut" : null;
};

/** What stops YOVLO, or what it does by itself. Null: nothing to say. */
const useStatus = (isHome: boolean, isInChat: boolean): ReactNode => {
  const { t } = useT();
  const nav = useNav();
  const { region } = useYovloFlags();
  const stop = useAutoStop();
  const away = useAwayNotice();
  const wasMoved = useCopilotNotice();
  const saved = useSavedSettings();
  // Lasting: no flash while the first answer is on its way.
  const isCopilotOnly = useLasting(
    !region && (wasMoved || hasAuto(saved.actions)),
    SHOW_AFTER_MS,
  );
  const hadSwipe = useSwipeNotice();
  const { paused } = useAutomation();
  const { actions } = useSettings();
  const { need } = useAiNeed();
  const aiOk = useAiOk();

  // It stops what goes out by itself: nothing to say where that is off.
  if (stop)
    return (
      <Notice
        icon={<Icons.TriangleAlert />}
        isAlert
        title={t("status.autoPausedTitle")}
        text={t(
          stop === "off" ? "status.autoDisabledDesc" : "status.autoPausedDesc",
        )}
      />
    );
  // In a chat too: Send waits until Resume.
  if ((isHome || isInChat) && paused)
    return (
      <Notice
        icon={<Icons.Pause />}
        title={t("status.paused")}
        text={t("status.pausedLine")}
        action={
          <Button size="lg" onClick={() => void setPaused(false, "chats")}>
            {t("status.resume")}
          </Button>
        }
      />
    );
  if (isHome && away)
    return (
      <Notice
        icon={<Icons.Flame />}
        title={t(`status.${away}`)}
        text={t(`status.${away}Desc`)}
        action={
          <Button size="lg" onClick={() => openChat()}>
            {t("common.openTinder")}
          </Button>
        }
      />
    );
  if (isCopilotOnly)
    return (
      <Notice
        icon={<Icons.Info />}
        text={t("mode.region")}
        onClose={
          wasMoved ? () => void storage.setCopilotNotice(false) : undefined
        }
      />
    );
  if (hadSwipe)
    return (
      <Notice
        icon={<Icons.Info />}
        title={t("swipeOff.title")}
        text={t("swipeOff.desc")}
        onClose={() => void storage.setSwipeNotice(false)}
      />
    );
  // Nothing goes out without an AI, so it isn't on either.
  if (isHome && hasAutoMessages(actions) && !need && aiOk !== false) {
    const mode = modeOf(actions);
    return (
      <Notice
        icon={<Icons.Bot />}
        isLive
        title={t("status.on", { mode: t(`mode.${mode}`) })}
        text={t(
          mode === "autopilot" ? "status.autopilotLine" : "status.customLine",
        )}
        action={
          <Button
            size="lg"
            variant="secondary"
            onClick={() => nav.open({ screen: "settings", page: "advanced" })}
          >
            {t("mode.change")}
          </Button>
        }
      />
    );
  }
  return null;
};

const Notice = ({
  icon,
  title,
  text,
  action,
  onClose,
  isAlert,
  isLive,
}: {
  icon: ReactNode;
  title?: string;
  text: string;
  action?: ReactNode;
  onClose?: () => void;
  isAlert?: boolean;
  /** YOVLO acts by itself: the breathing edge, like on the Tinder tab. */
  isLive?: boolean;
}) => {
  const { t } = useT();
  return (
    <Card
      className={cn(
        "mb-5 flex flex-wrap items-center gap-3 p-4",
        isLive && "yovlo-live",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "flex size-10 shrink-0 items-center justify-center self-start rounded-full [&>svg]:size-5",
          isAlert
            ? "bg-destructive/15 text-destructive"
            : "bg-muted text-foreground",
        )}
      >
        {icon}
      </span>
      {/* Under this width the button drops to its own line, not the words. */}
      <span className="flex min-w-36 flex-1 flex-col gap-0.5 text-sm">
        {title ? <span className="font-semibold">{title}</span> : null}
        <span className={title && "text-muted-foreground"}>{text}</span>
      </span>
      {action}
      {onClose ? (
        <Button
          size="icon-sm"
          variant="ghost"
          className={cn(HIT, "self-start")}
          aria-label={t("account.dismiss")}
          onClick={onClose}
        >
          <Icons.X />
        </Button>
      ) : null}
    </Card>
  );
};

/** A message that may be out: the open chat's, else the one holding up Send. */
const useUnsure = (matchId?: string) => {
  const { log, out } = useSendStates();
  const conversations = useConversations();
  const find = (id?: string) => conversations.find((c) => c.matchId === id);
  const open = find(matchId);
  const mine = open && out(open);
  const slot = log.outbox;
  const entry =
    open && mine?.state === "unsure"
      ? { matchId: open.matchId, text: mine.record.text }
      : slot && isSlotUnsure(log, find(slot.matchId))
        ? { matchId: slot.matchId, text: slot.text }
        : null;
  return entry && { ...entry, name: find(entry.matchId)?.name };
};

const DeliveryCheck = ({
  matchId,
  text,
  name,
}: {
  matchId: string;
  text: string;
  name?: string;
}) => {
  const { t } = useT();
  return (
    <Card className="mb-5 grid gap-2.5 p-4 text-sm">
      <p role="status" className="break-words">
        {name && (
          <strong>
            <bdi>{name}</bdi>
            {" · "}
          </strong>
        )}
        {t("chat.status.unsure")}
      </p>
      <Button size="lg" onClick={() => openChat(matchId)}>
        {t("common.openInTinder")}
      </Button>
      <Button
        size="lg"
        variant="secondary"
        onClick={() => {
          // This card goes away: keep the keyboard on the screen under it.
          document.querySelector<HTMLElement>(".yovlo-screen")?.focus();
          void outboxOp({ kind: "checked", matchId, text });
        }}
      >
        {t("chat.checked")}
      </Button>
    </Card>
  );
};

/** The last draft found no AI: one line that leads on. */
const AiProblem = () => {
  const { t } = useT();
  const nav = useNav();
  const aiOk = useAiOk();
  const { need } = useAiNeed();
  const [isOpen, setIsOpen] = useState(false);
  if (aiOk !== false) return null;
  if (need === "downloading")
    return (
      <Card className="mb-5 p-4 text-sm font-semibold" role="status">
        {t(AI_NEED_TEXT.downloading)}
      </Card>
    );
  // These two are solved right here, the others in Settings.
  const opensHere = need === "cloudOff" || need === "paymentDue";
  if (opensHere && isOpen)
    return (
      <Card className="mb-5 p-4">
        <AiNotice isAnswer />
      </Card>
    );

  return (
    <button
      type="button"
      aria-expanded={opensHere ? false : undefined}
      onClick={() =>
        opensHere
          ? setIsOpen(true)
          : nav.open({ screen: "settings", page: "ai" })
      }
      className="bg-card shadow-soft hover:bg-muted mb-5 flex min-h-14 w-full items-center gap-3 rounded-3xl px-4 py-2 text-start text-sm font-semibold transition-colors"
    >
      <Icons.Sparkles aria-hidden className="size-5 shrink-0" />
      <span className="min-w-0 flex-1">
        {t(
          need && need !== "connect" && need !== "signIn"
            ? AI_NEED_TEXT[need]
            : "ai.banner",
        )}
      </span>
      <Icons.ChevronRight
        aria-hidden
        className={cn(
          "text-muted-foreground size-4 shrink-0",
          opensHere ? "rotate-90" : "rtl:rotate-180",
        )}
      />
    </button>
  );
};
