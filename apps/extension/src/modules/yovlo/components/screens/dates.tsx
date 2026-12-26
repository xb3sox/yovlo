import { useEffect, useMemo, useRef, useState } from "react";

import { intlLocale } from "@workspace/shared/utils";
import { cn } from "@workspace/ui";
import { Button } from "@workspace/ui-web/button";
import { Icons } from "@workspace/ui-web/icons";

import {
  Avatar,
  Card,
  DatePill,
  EmptyState,
  HIT,
  Pill,
  Section,
  useNav,
} from "~/modules/yovlo/components/panel/kit";
import { datesView, metToAsk } from "~/modules/yovlo/lib/dates-view";
import { useSiteConversations, useT } from "~/modules/yovlo/lib/hooks";
import { datesOf, whenOf } from "~/modules/yovlo/lib/journey";
import { storage } from "~/modules/yovlo/lib/storage";
import { confirmDate } from "~/modules/yovlo/lib/telemetry";

import { ThisWeek } from "./week";

import type { Conversation } from "~/modules/yovlo/lib/storage";

/** Dates: the next one up close, "Did you meet?", what waits, past ones on tap. */
export const Dates = () => {
  const { t, locale } = useT();
  const nav = useNav();
  const conversations = useSiteConversations();
  // A minute clock: "tomorrow" turns into "today" and a date that has started
  // stops being the next one, even when nothing in storage changes.
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);
  const { groups, upcoming, past } = useMemo(
    () => ({
      groups: datesView(conversations, now),
      ...datesOf(conversations, now),
    }),
    [conversations, now],
  );

  const [showsPast, setShowsPast] = useState(false);
  const fmt = new Intl.DateTimeFormat(intlLocale(locale), {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
  const open = (c: Conversation) =>
    nav.open({ screen: "chat", matchId: c.matchId });
  const { featured, needsStep, confirmed, undated } = groups;
  const edit = (c: Conversation) => (
    <Button
      size="sm"
      variant="outline"
      // Solid in dark: it can sit on the peach card.
      className="text-foreground dark:bg-background dark:hover:bg-muted relative flex-1 after:absolute after:inset-x-0 after:-inset-y-1"
      onClick={() => nav.open({ screen: "plan", matchId: c.matchId })}
    >
      {t("plan.edit")}
    </Button>
  );
  const stepCard = (c: Conversation) => (
    <DateCard
      key={c.matchId}
      c={c}
      fmt={fmt}
      actions={
        <>
          {whenOf(c.date?.when) !== null ? edit(c) : null}
          {whenOf(c.date?.when) === null ? (
            <Button
              size="sm"
              className={cn(HIT, "flex-1")}
              onClick={() => nav.open({ screen: "plan", matchId: c.matchId })}
            >
              <Icons.CalendarHeart /> {t("dates.setDay")}
            </Button>
          ) : (
            <Button
              size="sm"
              className={cn(HIT, "flex-1")}
              onClick={() => void confirmDate(c.matchId)}
            >
              <Icons.CalendarCheck /> {t("chat.confirm")}
            </Button>
          )}
          <Button
            size="sm"
            variant="secondary"
            className={cn(HIT, "flex-1")}
            onClick={() => open(c)}
          >
            {t("dates.openChat")}
          </Button>
        </>
      }
    />
  );

  const waiting = [...needsStep, ...undated];

  return (
    <div className="flex flex-col gap-5">
      {featured ? (
        <NextDate c={featured} days={groups.featuredDays} />
      ) : (
        <h1 className="text-[2rem] leading-tight font-extrabold tracking-tight text-balance rtl:tracking-normal">
          {t("tab.dates")}
        </h1>
      )}
      <DidYouMeet ask={metToAsk(conversations, now)} />
      {waiting.length ? (
        <Section title={t("dates.needsStep")}>{waiting.map(stepCard)}</Section>
      ) : null}
      {confirmed.length ? (
        <Section title={t("dates.alsoConfirmed")}>
          {confirmed.map((c) => (
            <DateCard
              key={c.matchId}
              c={c}
              fmt={fmt}
              actions={
                <>
                  {edit(c)}
                  <Button
                    size="sm"
                    variant="secondary"
                    className={cn(HIT, "flex-1")}
                    onClick={() => open(c)}
                  >
                    {t("dates.openChat")}
                  </Button>
                </>
              }
            />
          ))}
        </Section>
      ) : null}
      {upcoming.length ? null : (
        <EmptyState
          icon={<Icons.CalendarHeart />}
          text={t("dates.empty")}
          action={
            <Button
              size="sm"
              variant="secondary"
              className={HIT}
              onClick={() => nav.go("chats")}
            >
              {t("dates.goChats")}
            </Button>
          }
        />
      )}
      <ThisWeek />
      {past.length ? (
        <div className="flex flex-col gap-3">
          <Button
            variant="ghost"
            className={cn(HIT, "self-start")}
            aria-expanded={showsPast}
            onClick={() => setShowsPast(!showsPast)}
          >
            {t("dates.pastDates")} ({past.length})
            <Icons.ChevronDown
              className={cn("transition-transform", showsPast && "rotate-180")}
            />
          </Button>
          {showsPast
            ? past.map((c) => (
                <DateCard
                  key={c.matchId}
                  c={c}
                  fmt={fmt}
                  isPast
                  actions={
                    <>
                      {c.date?.met === false ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className={cn(HIT, "flex-1")}
                          onClick={() =>
                            nav.open({ screen: "plan", matchId: c.matchId })
                          }
                        >
                          {t("dates.newDay")}
                        </Button>
                      ) : null}
                      <Button
                        size="sm"
                        variant="secondary"
                        className={cn(HIT, "flex-1")}
                        onClick={() => open(c)}
                      >
                        {t("dates.openChat")}
                      </Button>
                    </>
                  }
                />
              ))
            : null}
        </div>
      ) : null}
    </div>
  );
};

/** The next confirmed date: the screen's title and one green ticket. */
const NextDate = ({ c, days }: { c: Conversation; days: number }) => {
  const { t, locale } = useT();
  const nav = useNav();
  const at = whenOf(c.date?.when);
  if (at === null) return null;
  const show = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(intlLocale(locale), options).format(at);
  const day =
    days < 2
      ? new Intl.RelativeTimeFormat(intlLocale(locale), {
          numeric: "auto",
        }).format(days, "day")
      : show(
          days < 7 ? { weekday: "long" } : { day: "numeric", month: "long" },
        );

  return (
    <>
      <h1 className="text-[2rem] leading-tight font-extrabold tracking-tight text-balance break-words rtl:tracking-normal">
        {t(days < 2 ? "dates.titleSoon" : "dates.titleOn", {
          name: c.name,
          day,
        })}
      </h1>
      <div className="bg-success text-success-foreground shadow-soft flex flex-col gap-4 rounded-3xl p-4">
        <div className="flex flex-wrap items-center gap-3">
          <span className="bg-card text-foreground flex size-14 shrink-0 flex-col items-center justify-center rounded-2xl leading-none">
            <b className="text-xl font-extrabold">{show({ day: "numeric" })}</b>
            <span className="text-xs font-medium">
              {show({ month: "short" })}
            </span>
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <b className="text-lg font-bold">
              {show({ hour: "numeric", minute: "2-digit" })}
            </b>
            {c.date?.place ? (
              <span className="text-sm break-words">{c.date.place}</span>
            ) : null}
          </span>
          <span className="flex items-center gap-1 text-xs font-semibold">
            <Icons.Check aria-hidden className="size-3.5 shrink-0" />
            {t("date.confirmed")}
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            className="bg-card text-foreground hover:bg-muted dark:bg-card dark:hover:bg-muted h-11 flex-1 border-transparent"
            onClick={() => nav.open({ screen: "plan", matchId: c.matchId })}
          >
            {t("plan.edit")}
          </Button>
          <Button
            className="h-11 flex-1"
            onClick={() => nav.open({ screen: "chat", matchId: c.matchId })}
          >
            {t("dates.openChat")}
          </Button>
        </div>
      </div>
    </>
  );
};

/** Asked once, after a confirmed date. The answer stays on this computer. */
const DidYouMeet = ({ ask }: { ask: Conversation | undefined }) => {
  const { t, locale } = useT();
  const nav = useNav();
  const [answer, setAnswer] = useState<{ c: Conversation; met: boolean }>();
  const said = useRef<HTMLParagraphElement>(null);
  // The buttons are gone: the keyboard goes to what replaced them.
  useEffect(() => {
    if (answer) said.current?.focus();
  }, [answer]);
  // One question a visit: the answer keeps the card until you leave.
  const c = answer?.c ?? ask;
  const at = whenOf(c?.date?.when);
  if (!c || at === null) return null;
  const say = (met: boolean) => {
    setAnswer({ c, met });
    void storage.setMet(c.matchId, met);
  };

  return (
    <Card className="flex flex-col gap-3 p-4">
      <div className="flex items-center gap-3">
        <Avatar name={c.name} photo={c.photo} className="size-12" />
        <span className="flex min-w-0 flex-1 flex-col">
          <h2 className="text-lg leading-snug font-bold break-words">
            {t("dates.didYouMeet", { name: c.name })}
          </h2>
          <span className="text-muted-foreground text-sm break-words">
            {new Intl.DateTimeFormat(intlLocale(locale), {
              weekday: "long",
              day: "numeric",
              month: "short",
            }).format(at)}
            {c.date?.place ? ` · ${c.date.place}` : null}
          </span>
        </span>
      </div>
      {answer ? (
        <>
          <p
            ref={said}
            tabIndex={-1}
            role="status"
            className="text-sm outline-none"
          >
            {t(answer.met ? "dates.saved" : "dates.noRush")}
          </p>
          {answer.met ? null : (
            <Button
              variant="secondary"
              className="h-11"
              onClick={() => nav.open({ screen: "plan", matchId: c.matchId })}
            >
              {t("dates.newDay")}
            </Button>
          )}
        </>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            className="h-11 flex-1"
            onClick={() => say(false)}
          >
            {t("dates.metNo")}
          </Button>
          <Button
            variant="secondary"
            className="h-11 flex-1"
            onClick={() => say(true)}
          >
            {t("dates.metYes")}
          </Button>
        </div>
      )}
      <p className="text-muted-foreground text-xs">{t("dates.onlyYou")}</p>
    </Card>
  );
};

/** One compact date: who, when, where, state, then the given actions. */
const DateCard = ({
  c,
  fmt,
  isPast,
  actions,
}: {
  c: Conversation;
  fmt: Intl.DateTimeFormat;
  isPast?: boolean;
  actions: React.ReactNode;
}) => {
  const { t } = useT();
  const d = c.date;
  if (!d) return null;
  // Unreadable text ("Sat 7 pm") is a normal state, never a crash.
  const at = whenOf(d.when);

  return (
    <Card className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <Avatar name={c.name} photo={c.photo} />
        <span className="flex min-w-0 flex-1 flex-col">
          {/* Wrap, never cut: the name is the point of the row. */}
          <span className="text-sm font-medium break-words">
            {t("dates.with", { name: c.name })}
          </span>
          <span className="text-muted-foreground flex items-center gap-1 text-xs">
            <Icons.Clock className="size-3 shrink-0" />
            <span className="min-w-0">
              {at === null ? t("dates.noDay") : fmt.format(at)}
            </span>
          </span>
          {d.place ? (
            <span className="text-muted-foreground flex items-center gap-1 text-xs">
              <Icons.MapPin className="size-3 shrink-0" />
              <span className="min-w-0 truncate">{d.place}</span>
            </span>
          ) : null}
        </span>
        {isPast ? (
          d.met ? (
            <Pill tone="success">
              <Icons.Check /> {t("dates.met")}
            </Pill>
          ) : null
        ) : (
          <DatePill date={d} />
        )}
      </div>
      <div className="flex flex-wrap gap-2">{actions}</div>
    </Card>
  );
};
