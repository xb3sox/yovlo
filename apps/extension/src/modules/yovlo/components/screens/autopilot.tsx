import { useId, useState } from "react";

import { Button } from "@workspace/ui-web/button";
import { Checkbox } from "@workspace/ui-web/checkbox";
import { Icons } from "@workspace/ui-web/icons";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@workspace/ui-web/sheet";

import {
  Card,
  ScreenHeader,
  Segmented,
  SwitchRow,
  Tile,
  useNav,
} from "~/modules/yovlo/components/panel/kit";
import { useAiNeed } from "~/modules/yovlo/lib/ai-need";
import { dealBreakerLabel } from "~/modules/yovlo/lib/deal-breakers";
import { useYovloFlags } from "~/modules/yovlo/lib/flags";
import {
  useLikeState,
  useSettings,
  useT,
  useTinderOpen,
} from "~/modules/yovlo/lib/hooks";
import { likesToday } from "~/modules/yovlo/lib/likes";
import {
  LIKES_PER_DAY,
  modeOf,
  sendsReplies,
  storage,
  withReplies,
} from "~/modules/yovlo/lib/storage";
import { trackModeChange } from "~/modules/yovlo/lib/telemetry";

import type { ReactNode } from "react";
import type { LikesPerDay } from "~/modules/yovlo/lib/storage";

/** The one place that says what YOVLO does by itself. */
export const Autopilot = () => {
  const { t } = useT();
  const { automation, region } = useYovloFlags();
  return (
    <div className="flex flex-col gap-4">
      <ScreenHeader title={t("mode.autopilot")} />
      {region ? null : (
        <Card className="flex flex-col gap-1">
          <p className="text-sm font-semibold">{t("autopilot.regionTitle")}</p>
          <p className="text-muted-foreground text-sm">
            {t("autopilot.regionDesc")}
          </p>
        </Card>
      )}
      <Card className="flex flex-col gap-4">
        {automation ? (
          <>
            <LikePeople />
            <SendReplies />
          </>
        ) : null}
        <div className="flex min-h-11 items-center gap-3">
          <Tile>
            <Icons.CalendarHeart />
          </Tile>
          <span className="flex flex-col">
            <span className="text-sm font-medium">{t("tab.dates")}</span>
            <span className="text-muted-foreground text-xs">
              {t("autopilot.dates")}
            </span>
          </span>
        </div>
      </Card>
      {automation ? (
        <>
          <DealBreakers />
          <p className="text-muted-foreground px-1 text-xs">
            {t("autopilot.note")}
          </p>
        </>
      ) : null}
    </div>
  );
};

/** Automatic likes: off until the user says yes here. */
const LikePeople = () => {
  const { t } = useT();
  const { actions, likesPerDay } = useSettings();
  const state = useLikeState();
  const isTinderClosed = useTinderOpen() === false;
  const isOn = actions.like === "auto";
  const status = isTinderClosed ? "waiting" : state.status;

  // More than today's count: go on, without waiting for the next look.
  const pick = async (next: LikesPerDay) => {
    await storage.setSettings({ likesPerDay: next });
    if (state.status === "done" && likesToday(state).likes < next)
      await storage.setLikeState({ status: "waiting" });
  };

  return (
    <div className="flex flex-col gap-3">
      <AutoSwitch
        id="like-people"
        icon={<Icons.Heart />}
        label={t("like.title")}
        desc={
          isOn
            ? [
                t("like.count", {
                  n: likesToday(state).likes,
                  max: likesPerDay,
                }),
                ...(status === "running" ? [] : [t(`like.${status}`)]),
              ].join(" · ")
            : t("like.desc", { max: likesPerDay })
        }
        isOn={isOn}
        ask={t("like.ask")}
        warn={t("like.warn", { max: likesPerDay })}
        onTurnOn={async () => {
          // A fresh yes looks again, also after Tinder ran out of likes.
          await storage.setLikeState({ status: "waiting", likesOutUntil: 0 });
          await storage.setSettings({
            actions: { ...actions, like: "auto" },
            riskAccepted: true,
          });
        }}
        onTurnOff={() => {
          const { like: _like, ...rest } = actions;
          void storage.setSettings({ actions: rest });
        }}
      />
      <div className="flex items-center gap-3">
        <span
          aria-hidden
          className="text-muted-foreground flex-1 ps-12 text-xs"
        >
          {t("like.perDay")}
        </span>
        <Segmented
          label={t("like.perDay")}
          className="w-40"
          value={String(likesPerDay)}
          options={LIKES_PER_DAY.map((n) => [String(n), n])}
          onChange={(v) => {
            const next = LIKES_PER_DAY.find((n) => String(n) === v);
            if (next) void pick(next);
          }}
        />
      </div>
    </div>
  );
};

/** First messages, replies and follow-ups go out by themselves. */
const SendReplies = () => {
  const { t } = useT();
  const settings = useSettings();
  const { actions } = settings;
  const { canSendAlone } = useAiNeed();
  const isOn = sendsReplies(settings);

  const save = (on: boolean) => {
    const next = withReplies(actions, on);
    trackModeChange(modeOf(actions), modeOf(next));
    return storage.setSettings({
      actions: next,
      autoTo: "both",
      ...(on && { riskAccepted: true }),
    });
  };

  return (
    <AutoSwitch
      id="send-replies"
      icon={<Icons.MessageCircle />}
      label={t("autopilot.send")}
      desc={t(canSendAlone ? "autopilot.sendDesc" : "autopilot.needsAi")}
      isOn={isOn}
      // Turning it off always works.
      disabled={!canSendAlone && !isOn}
      ask={t("autopilot.sendAsk")}
      warn={t("autopilot.sendWarn")}
      onTurnOn={() => save(true)}
      onTurnOff={() => void save(false)}
    />
  );
};

/** On takes a second tap with the risk said out loud; off takes one. */
const AutoSwitch = ({
  id,
  icon,
  label,
  desc,
  isOn,
  disabled,
  ask,
  warn,
  onTurnOn,
  onTurnOff,
}: {
  id: string;
  icon: ReactNode;
  label: string;
  desc: string;
  isOn: boolean;
  disabled?: boolean;
  /** The question on the sheet, and all of what it turns on. */
  ask: string;
  warn: string;
  onTurnOn: () => Promise<void>;
  onTurnOff: () => void;
}) => {
  const { t } = useT();
  const { riskAccepted } = useSettings();
  const [isAsking, setIsAsking] = useState(false);
  const [hasTicked, setHasTicked] = useState(false);
  const tick = useId();
  const close = () => {
    setIsAsking(false);
    setHasTicked(false);
  };

  return (
    <>
      <SwitchRow
        id={id}
        icon={icon}
        label={label}
        desc={desc}
        checked={isOn}
        disabled={disabled}
        onCheckedChange={(on) => (on ? setIsAsking(true) : onTurnOff())}
      />
      <Sheet
        open={isAsking}
        onOpenChange={(open) => (open ? undefined : close())}
      >
        <SheetContent
          side="bottom"
          showCloseButton={false}
          className="text-foreground max-h-[90dvh] gap-4 overflow-y-auto rounded-t-3xl p-5"
        >
          <SheetTitle className="text-xl font-bold">{ask}</SheetTitle>
          <SheetDescription>{warn}</SheetDescription>
          <div className="flex gap-3 text-sm">
            <Icons.TriangleAlert
              aria-hidden
              className="mt-0.5 size-4 shrink-0"
            />
            <span className="flex flex-col gap-0.5">
              <span className="font-semibold">{t("autopilot.risk")}</span>
              <span className="text-muted-foreground">
                {t("autopilot.riskDesc")}
              </span>
            </span>
          </div>
          {riskAccepted ? null : (
            <label
              htmlFor={tick}
              className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium"
            >
              <Checkbox
                id={tick}
                checked={hasTicked}
                onCheckedChange={setHasTicked}
              />
              {t("mode.riskAck")}
            </label>
          )}
          <div className="flex flex-col gap-1">
            <Button
              className="h-12 rounded-full"
              disabled={!riskAccepted && !hasTicked}
              onClick={() => {
                close();
                void onTurnOn();
              }}
            >
              {t("mode.autoOn")}
            </Button>
            <Button variant="ghost" className="h-11" onClick={close}>
              {t("mode.notNow")}
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
};

/** Who is never liked; the list itself has its own page. */
const DealBreakers = () => {
  const { t } = useT();
  const nav = useNav();
  const { boundaries } = useSettings();
  return (
    <button
      type="button"
      onClick={() => nav.open({ screen: "settings", page: "dealBreakers" })}
      className="bg-card shadow-soft hover:bg-muted flex min-h-16 w-full items-center gap-3 rounded-3xl px-4 py-2 text-start transition-colors"
    >
      <Tile>
        <Icons.Ban />
      </Tile>
      <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3">
        <span className="text-sm font-medium">{t("prefs.boundaries")}</span>
        <span className="text-muted-foreground max-w-full truncate text-xs">
          {boundaries.length
            ? boundaries.map((b) => dealBreakerLabel(b, t)).join(", ")
            : t("settings.data.none")}
        </span>
      </span>
      <Icons.ChevronRight
        aria-hidden
        className="text-muted-foreground size-4 shrink-0 rtl:rotate-180"
      />
    </button>
  );
};
