import { useEffect, useState } from "react";

import { cn } from "@workspace/ui";
import { Button } from "@workspace/ui-web/button";
import { Icons } from "@workspace/ui-web/icons";

import { useAccount } from "~/modules/yovlo/lib/account";
import { useDashboardOpen } from "~/modules/yovlo/lib/account-watch";
import { useAiNeed } from "~/modules/yovlo/lib/ai-need";
import { useYovloFlags } from "~/modules/yovlo/lib/flags";
import {
  useAiOk,
  useAutomation,
  useConversations,
  useCopilotNotice,
  useRepliesNotice,
  useSavedSettings,
  useSiteConversations,
  useSwipeNotice,
  useSyncOfferClosed,
  useT,
  useTinderChanged,
  useTinderLoggedOut,
  useTinderOpen,
} from "~/modules/yovlo/lib/hooks";
import { outboxOp } from "~/modules/yovlo/lib/outbox";
import { useSendStates } from "~/modules/yovlo/lib/send-state";
import { isSlotUnsure } from "~/modules/yovlo/lib/sends";
import { hasAuto, storage } from "~/modules/yovlo/lib/storage";
import { setCloudSync, useCloudCopy } from "~/modules/yovlo/lib/sync";
import { setPaused } from "~/modules/yovlo/lib/telemetry";

import { AI_NEED_TEXT, AiNotice } from "./ai-notice";
import { AutoHoldBar } from "./auto-hold";
import { Card, HIT, useNav } from "./kit";
import { useHold } from "./pause";
import { openChat, refreshTinder, silentTinder } from "./shared";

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

const PING_EVERY_MS = 5000;

/** The Tinder tab is open but no longer tells YOVLO anything. */
const useTinderSilent = () => {
  const [isSilent, setIsSilent] = useState(false);
  useEffect(() => {
    let isOn = true;
    const check = async () => {
      const id = await silentTinder();
      if (isOn) setIsSilent(id !== null);
    };
    void check();
    const timer = setInterval(() => void check(), PING_EVERY_MS);
    return () => {
      isOn = false;
      clearInterval(timer);
    };
  }, []);
  // Lasting: a page that is still loading answers in a moment.
  return useLasting(isSilent, SHOW_AFTER_MS);
};

/**
 * One notice at a time, safety first; the next shows when this one is solved.
 * 1 a message about to go out, 2 one that may be out, then what stops YOVLO.
 */
export const Notices = ({
  matchId,
  isHome,
  isPlan = false,
  isAutopilot = false,
}: {
  /** The chat that is open. */
  matchId?: string;
  /** On Chats: also how YOVLO is doing, not only what went wrong. */
  isHome: boolean;
  /** Plan a date: its Send waits until Resume. */
  isPlan?: boolean;
  /** That page says itself where Autopilot is not available. */
  isAutopilot?: boolean;
}) => {
  const isHolding = useHold() !== null;
  const unsure = useUnsure(matchId);
  const status = useStatus(isHome, isPlan, isAutopilot);

  return (
    <>
      <AutoHoldBar isHome={isHome} />
      {!isHolding && unsure ? <DeliveryCheck {...unsure} /> : null}
      {/* Always mounted, so screen readers announce the text when it appears. */}
      <div role="status">{isHolding || unsure ? null : status}</div>
      {isHome && !isHolding && !unsure && !status ? <AiProblem /> : null}
    </>
  );
};

/** Why nothing goes out by itself, whatever the user picked. */
export const useAutoStop = () => {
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
const useStatus = (
  isHome: boolean,
  isPlan: boolean,
  isAutopilot: boolean,
): ReactNode => {
  const { t } = useT();
  const { region } = useYovloFlags();
  const stop = useAutoStop();
  const away = useAwayNotice();
  const isSilent = useTinderSilent();
  const wasMoved = useCopilotNotice();
  const saved = useSavedSettings();
  // Lasting: no flash while the first answer is on its way.
  const isCopilotOnly = useLasting(
    !region && (wasMoved || hasAuto(saved.actions)),
    SHOW_AFTER_MS,
  );
  const linksFor = useSyncOffer(isHome);
  const hadSwipe = useSwipeNotice();
  const hadLevels = useRepliesNotice();
  const { paused } = useAutomation();
  const hasChats = useSiteConversations().length > 0;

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
  // The chat and the dock on Chats say it themselves.
  if (isPlan && paused)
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
  // Before "Log in": a silent tab can't take that note back.
  if (isSilent && away !== "coaching")
    return (
      <Notice
        icon={<Icons.RefreshCw />}
        title={t("status.silent")}
        text={t("status.silentDesc")}
        action={
          <Button className={HIT} onClick={() => void refreshTinder()}>
            {t("status.refresh")}
          </Button>
        }
      />
    );
  // On the dashboard Tinder is often closed: this is what helps there.
  if (linksFor) return <SyncOffer userId={linksFor} />;
  // With no chats to show, home says it in full.
  if (isHome && away && hasChats)
    return (
      <Notice
        icon={<Icons.Flame />}
        title={t(`status.${away}`)}
        action={
          <Button className={HIT} onClick={() => openChat()}>
            {t("common.openTinder")}
          </Button>
        }
      />
    );
  if (isCopilotOnly && !isAutopilot)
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
  if (hadLevels)
    return (
      <Notice
        icon={<Icons.Info />}
        title={t("autopilot.changed")}
        text={t("autopilot.changedDesc")}
        onClose={() => void storage.setRepliesNotice(false)}
      />
    );
  return null;
};

const Notice = ({
  icon,
  title,
  text,
  action,
  onClose,
  isAlert,
}: {
  icon: ReactNode;
  title?: string;
  text?: string;
  action?: ReactNode;
  onClose?: () => void;
  isAlert?: boolean;
}) => {
  const { t } = useT();
  return (
    <Card className="mb-5 flex flex-wrap items-center gap-3 p-4">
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
      <span className="flex min-w-28 flex-1 flex-col gap-0.5 text-sm">
        {title ? <span className="font-semibold">{title}</span> : null}
        {text ? (
          <span className={title && "text-muted-foreground"}>{text}</span>
        ) : null}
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

/** Whose dashboard is open beside the panel and not linked yet. */
const useSyncOffer = (isHome: boolean) => {
  const { user } = useAccount();
  const { isOn } = useCloudCopy();
  const isClosed = useSyncOfferClosed();
  const isDashboardOpen = useDashboardOpen();
  const hasAiProblem = useAiOk() === false;
  return isHome && isDashboardOpen && !isOn && !isClosed && !hasAiProblem
    ? user?.id
    : undefined;
};

/** One tap links it: nothing goes up before that. */
const SyncOffer = ({ userId }: { userId: string }) => {
  const { t } = useT();
  return (
    <Notice
      icon={<Icons.RefreshCw />}
      title={t("settings.syncOffer")}
      text={t("settings.syncDesc")}
      action={
        <Button
          size="lg"
          className="w-full"
          onClick={() => void setCloudSync(userId, true)}
        >
          {t("settings.syncOn")}
        </Button>
      }
      onClose={() => void storage.closeSyncOffer()}
    />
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
