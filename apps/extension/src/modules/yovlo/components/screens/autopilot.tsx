import { useId, useState } from "react";

import { cn } from "@workspace/ui";
import { Button } from "@workspace/ui-web/button";
import { Checkbox } from "@workspace/ui-web/checkbox";
import { Icons } from "@workspace/ui-web/icons";
import { Input } from "@workspace/ui-web/input";
import { Progress } from "@workspace/ui-web/progress";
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
  useNav,
} from "~/modules/yovlo/components/panel/kit";
import { openTinderProfile } from "~/modules/yovlo/components/panel/shared";
import { useAiNeed } from "~/modules/yovlo/lib/ai-need";
import { useYovloFlags } from "~/modules/yovlo/lib/flags";
import {
  useAutomation,
  useLikeState,
  useSettings,
  useT,
  useTaste,
  useTinderOpen,
} from "~/modules/yovlo/lib/hooks";
import { isSkippedOut, likesToday, SKIP_AGE } from "~/modules/yovlo/lib/likes";
import {
  isAllOff,
  LIKE_PACES,
  LIKES_ASK_OVER,
  MAX_LIKES_PER_DAY,
  modeOf,
  PACE_ASK_OVER,
  sendsReplies,
  storage,
  withDrafts,
  withReplies,
} from "~/modules/yovlo/lib/storage";
import {
  EMPTY_TASTE,
  passesOn,
  TASTE_READY,
  tasteOf,
} from "~/modules/yovlo/lib/taste";
import { trackModeChange } from "~/modules/yovlo/lib/telemetry";

import type { ReactNode } from "react";
import type { Settings } from "~/modules/yovlo/lib/storage";
import type { Taste } from "~/modules/yovlo/lib/taste";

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
      {automation ? (
        <Card>
          <LikePeople />
        </Card>
      ) : null}
      <Card className="flex flex-col gap-4">
        <NeedsAi />
        <WriteDrafts />
        {automation ? <SendReplies /> : null}
      </Card>
      {automation ? (
        <p className="text-muted-foreground px-1 text-xs">
          {t("autopilot.note")}
        </p>
      ) : null}
    </div>
  );
};

/** No AI may write unasked: why, once for both switches, with the way on. */
const NeedsAi = () => {
  const { t } = useT();
  const nav = useNav();
  const { canSendAlone } = useAiNeed();
  return canSendAlone ? null : (
    <div className="flex items-center gap-3">
      <p className="min-w-0 flex-1 text-sm">{t("autopilot.needsAi")}</p>
      <Button
        className="h-11 shrink-0 rounded-full px-4"
        onClick={() => nav.open({ screen: "settings", page: "ai" })}
      >
        {t("autopilot.setUp")}
      </Button>
    </div>
  );
};

/** Drafts wait for the user's Send; this one needs no yes. */
const WriteDrafts = () => {
  const { t } = useT();
  const settings = useSettings();
  const { actions } = settings;
  return (
    <SwitchRow
      id="write-drafts"
      icon={<Icons.Pencil />}
      label={t("autopilot.drafts")}
      desc={t(
        sendsReplies(settings)
          ? "autopilot.draftsDescAuto"
          : "autopilot.draftsDesc",
      )}
      checked={!isAllOff(actions)}
      onCheckedChange={(on) => {
        const next = withDrafts(actions, on);
        trackModeChange(modeOf(actions), modeOf(next));
        void storage.setSettings({ actions: next });
      }}
    />
  );
};

/** How many likes, and how fast. */
type Amount = Pick<Settings, "likesPerDay" | "likesPerMinute">;

/** This many, or this fast, takes one more yes: the risk grows with them. */
const isMany = ({ likesPerDay, likesPerMinute }: Amount) =>
  likesPerDay > LIKES_ASK_OVER || likesPerMinute > PACE_ASK_OVER;

/** Automatic likes: off until the user says yes here. */
const LikePeople = () => {
  const { t } = useT();
  const settings = useSettings();
  const { actions, likesPerDay, likesPerMinute, manyLikes } = settings;
  const { likeWho = "everyone" } = settings;
  const state = useLikeState();
  const today = likesToday(state);
  const isTinderClosed = useTinderOpen() === false;
  const isOn = actions.like === "auto";
  const { paused } = useAutomation();
  const status = isTinderClosed ? "waiting" : state.status;
  const isOver = ["done", "outOfLikes", "stuck"].includes(status);
  /** Why nobody is liked right now, if so. */
  const note =
    paused && !isOver
      ? "status.paused"
      : status === "running"
        ? null
        : status === "done" && isSkippedOut(today, settings)
          ? "like.skippedOut"
          : (`like.${status}` as const);

  /** The change that waits for a yes. */
  const [asked, setAsked] = useState<Partial<Amount> | null>(null);

  const save = async (next: Partial<Amount>, isYes = false) => {
    await storage.setSettings({ ...next, ...(isYes && { manyLikes: true }) });
    // More than today's count: go on, without waiting for the next look.
    if (state.status === "done" && today.likes < (next.likesPerDay ?? 0))
      await storage.setLikeState({ status: "waiting" });
  };
  // While likes are off, turning them on asks, with the numbers in it.
  const pick = (next: Partial<Amount>) =>
    isOn && !manyLikes && isMany({ likesPerDay: 0, likesPerMinute: 1, ...next })
      ? setAsked(next)
      : void save(next);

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
                  n: today.likes,
                  max: likesPerDay,
                }),
                ...(note ? [t(note)] : []),
              ].join(" · ")
            : t("like.desc", { max: likesPerDay })
        }
        isOn={isOn}
        ask={t("like.ask")}
        warn={[
          t(likeWho === "myType" ? "like.warnMyType" : "like.warn", {
            max: likesPerDay,
            pace: likesPerMinute,
          }),
          ...(isMany(settings) ? [t("like.moreWarn")] : []),
        ].join(" ")}
        onTurnOn={async () => {
          // A fresh yes looks again, also after Tinder ran out of likes.
          await storage.setLikeState({ status: "waiting", likesOutUntil: 0 });
          // It covers what the sheet said, not what an older one did.
          await storage.setSettings({
            actions: { ...actions, like: "auto" },
            likeWho,
            riskAccepted: true,
            manyLikes: isMany(settings),
          });
          await storage.setSwipeNotice(false);
        }}
        onTurnOff={() => {
          const { like: _like, ...rest } = actions;
          void storage.setSettings({ actions: rest });
        }}
      />
      {isOn ? (
        <div className="flex flex-col gap-2 ps-12">
          <Progress
            aria-label={t("like.title")}
            value={Math.min(today.likes, likesPerDay)}
            max={likesPerDay}
          />
          <Skipped why={today.why} />
        </div>
      ) : null}
      <div className="divide-border flex flex-col divide-y ps-12">
        <div className={ROW}>
          <label htmlFor="likes-per-day" className="flex-1">
            {t("like.perDay")}
          </label>
          <LikesNumber
            value={likesPerDay}
            onPick={(next) => pick({ likesPerDay: next })}
          />
        </div>
        <div className={ROW}>
          <span className="flex-1">{t("like.perMinute")}</span>
          <Segmented
            label={t("like.perMinute")}
            value={String(likesPerMinute)}
            onChange={(next) => {
              const pace = LIKE_PACES.find((n) => String(n) === next);
              if (pace) pick({ likesPerMinute: pace });
            }}
            options={LIKE_PACES.map((n) => [
              String(n),
              <span key={n} className="min-w-5 tabular-nums">
                {n}
              </span>,
            ])}
          />
        </div>
        <div className="flex flex-col">
          <div className={ROW}>
            <span className="flex-1">{t("like.who")}</span>
            <Segmented
              label={t("like.who")}
              value={likeWho}
              onChange={(next) => void storage.setSettings({ likeWho: next })}
              options={[
                ["everyone", t("like.everyone")],
                ["myType", t("like.myType")],
              ]}
            />
          </div>
          {likeWho === "myType" ? <MyType /> : null}
        </div>
        {/* Set in Tinder, not here. */}
        <button
          type="button"
          onClick={openTinderProfile}
          className={cn(ROW, "hover:bg-muted text-start transition-colors")}
        >
          <span className="flex-1">{t("like.ageDistance")}</span>
          <span className="text-muted-foreground">{t("like.inTinder")}</span>
          <Icons.ExternalLink
            aria-hidden
            className="text-muted-foreground size-4 shrink-0"
          />
        </button>
      </div>
      <RiskSheet
        isOpen={asked !== null}
        ask={
          asked?.likesPerMinute
            ? t("like.paceAsk", { n: asked.likesPerMinute })
            : t("like.moreAsk", { max: LIKES_ASK_OVER })
        }
        warn={t("like.moreWarn")}
        yes={
          asked?.likesPerMinute
            ? t("like.paceYes", { n: asked.likesPerMinute })
            : t("like.moreYes", { max: asked?.likesPerDay ?? likesPerDay })
        }
        onYes={() => void (asked && save(asked, true))}
        onClose={() => setAsked(null)}
      />
    </div>
  );
};

const ROW = "flex min-h-16 items-center gap-3 text-sm";

/** What "My type" knows so far, and the way to start over. */
const MyType = () => {
  const { t } = useT();
  const taste = tasteOf(useTaste());
  const { why = {} } = useLikeState();
  const { swipes: n } = taste;
  const skips = passesOn(taste);
  /** Kept until the user leaves this page: one tap brings it back. */
  const [forgotten, setForgotten] = useState<{
    taste: Taste;
    why: Record<string, number>;
  } | null>(null);
  const canUndo = forgotten !== null && n === 0;
  const { paused } = useAutomation();

  return (
    <div className="flex items-start gap-3 pb-2">
      <p
        role="status"
        className="text-muted-foreground min-w-0 flex-1 text-xs leading-5 wrap-anywhere"
      >
        {n < TASTE_READY
          ? t(paused ? "like.learningPaused" : "like.learning", {
              n,
              all: TASTE_READY,
            })
          : skips.length
            ? t("like.learned", {
                n,
                why: skips
                  .map((trait) => t("like.trait", { trait }))
                  .join(" · "),
              })
            : t("like.noPattern", { n })}
      </p>
      {n > 0 || canUndo ? (
        <Button
          variant="ghost"
          className="-mt-3 h-11 shrink-0 rounded-full px-3 text-xs"
          onClick={() => {
            if (!canUndo) setForgotten({ taste, why });
            void storage.setTaste(canUndo ? forgotten.taste : EMPTY_TASTE);
            // Today's skips name what it learned; an age is none of that.
            const age = why[SKIP_AGE];
            void storage.setLikeState({
              why: canUndo
                ? { ...forgotten.why, ...why }
                : age
                  ? { [SKIP_AGE]: age }
                  : {},
            });
          }}
        >
          {canUndo ? t("chat.undoChoice") : t("like.forget")}
        </Button>
      ) : null}
    </div>
  );
};

/** Why people were skipped today: in the profile's words, or their age. */
const Skipped = ({ why }: { why: Record<string, number> }) => {
  const { t } = useT();
  const reasons = Object.entries(why).toSorted(([, a], [, b]) => b - a);
  return reasons.length ? (
    <p className="text-muted-foreground text-xs wrap-anywhere">
      {t("like.skipped", {
        why: reasons
          .map(
            ([trait, n]) =>
              `${trait === SKIP_AGE ? t("like.why.age") : t("like.trait", { trait })} ${n}`,
          )
          .join(" · "),
      })}
    </p>
  ) : null;
};

const STEP = 5;
/** What was typed, in Latin or Arabic digits; null when it is no number. */
const toNumber = (text: string) => {
  const latin = text.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  // "2.5" or "-10" is no number of likes: never guessed into another one.
  const n = /^\s*\d+\s*$/.test(latin) ? Number(latin) : 0;
  return n ? Math.min(n, MAX_LIKES_PER_DAY) : null;
};

/** Any number: type it, or go by fives. */
const LikesNumber = ({
  value,
  onPick,
}: {
  value: number;
  onPick: (next: number) => void;
}) => {
  const { t } = useT();
  /** What is being typed; null shows what is saved. */
  const [text, setText] = useState<string | null>(null);
  const done = () => {
    const next = text === null ? null : toNumber(text);
    setText(null);
    if (next && next !== value) onPick(next);
  };
  return (
    <div className="flex items-center gap-1">
      <Button
        variant="outline"
        size="icon"
        className="size-11 rounded-full"
        aria-label={t("like.fewer")}
        disabled={value <= 1}
        onClick={() =>
          onPick(Math.max(1, (Math.ceil(value / STEP) - 1) * STEP))
        }
      >
        <Icons.Minus />
      </Button>
      <Input
        id="likes-per-day"
        inputMode="numeric"
        autoComplete="off"
        maxLength={4}
        className="w-16 text-center font-semibold tabular-nums"
        value={text ?? String(value)}
        onChange={(e) => setText(e.target.value)}
        onFocus={(e) => e.target.select()}
        onBlur={done}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") setText(null);
        }}
      />
      <Button
        variant="outline"
        size="icon"
        className="size-11 rounded-full"
        aria-label={t("like.more")}
        disabled={value >= MAX_LIKES_PER_DAY}
        onClick={() =>
          onPick(
            Math.min(MAX_LIKES_PER_DAY, (Math.floor(value / STEP) + 1) * STEP),
          )
        }
      >
        <Icons.Plus />
      </Button>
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
      desc={t("autopilot.sendDesc")}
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
  const [isAsking, setIsAsking] = useState(false);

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
      <RiskSheet
        isOpen={isAsking}
        ask={ask}
        warn={warn}
        yes={t("mode.autoOn")}
        onYes={() => void onTurnOn()}
        onClose={() => setIsAsking(false)}
      />
    </>
  );
};

/** The risk said out loud, and one button that says yes to it. */
const RiskSheet = ({
  isOpen,
  ask,
  warn,
  yes,
  onYes,
  onClose,
}: {
  isOpen: boolean;
  ask: string;
  warn: string;
  yes: string;
  onYes: () => void;
  onClose: () => void;
}) => {
  const { t } = useT();
  const { riskAccepted } = useSettings();
  const [hasTicked, setHasTicked] = useState(false);
  const tick = useId();
  const close = () => {
    onClose();
    setHasTicked(false);
  };

  return (
    <Sheet open={isOpen} onOpenChange={(open) => (open ? undefined : close())}>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        className="text-foreground max-h-[90dvh] gap-4 overflow-y-auto rounded-t-3xl p-5"
      >
        <SheetTitle className="text-xl font-bold">{ask}</SheetTitle>
        <SheetDescription>{warn}</SheetDescription>
        <div className="flex gap-3 text-sm">
          <Icons.TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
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
              onYes();
            }}
          >
            {yes}
          </Button>
          <Button variant="ghost" className="h-11" onClick={close}>
            {t("mode.notNow")}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
};
