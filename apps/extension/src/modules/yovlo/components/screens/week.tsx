import { useMemo } from "react";

import { intlLocale } from "@workspace/shared/utils";
import { Icons } from "@workspace/ui-web/icons";

import { Coach } from "~/modules/yovlo/components/panel/coach";
import {
  Card,
  ScreenHeader,
  Section,
  ago,
  useNav,
} from "~/modules/yovlo/components/panel/kit";
import {
  useActivity,
  useSiteConversations,
  useT,
} from "~/modules/yovlo/lib/hooks";
import { ENOUGH, insightsOf } from "~/modules/yovlo/lib/journey";

import type { ActivityKind } from "~/modules/yovlo/lib/storage";

const useWeek = () => {
  const activity = useActivity();
  const conversations = useSiteConversations();
  // The clock is read inside the memo, again whenever the data changes.
  return useMemo(
    () => ({ activity, ...insightsOf(activity, conversations) }),
    [activity, conversations],
  );
};

/** Three real numbers from the last 7 days. Never an estimate. */
const Stats = ({ week }: { week: ReturnType<typeof useWeek> }) => {
  const { t, locale } = useT();
  const percent = new Intl.NumberFormat(intlLocale(locale), {
    style: "percent",
  });
  const stats = [
    [String(week.sent), t("week.sent")],
    ...(week.replyRate === null
      ? []
      : [[percent.format(week.replyRate), t("week.answered")] as const]),
    [String(week.dates), t("week.dates")],
  ] as const;
  return (
    <span className="flex flex-1 gap-2">
      {stats.map(([n, label]) => (
        <span key={label} className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-2xl font-bold tabular-nums">{n}</span>
          <span className="text-muted-foreground text-xs leading-tight">
            {label}
          </span>
        </span>
      ))}
    </span>
  );
};

/** A few messages say nothing yet, so no numbers until then. */
const isEarly = (week: ReturnType<typeof useWeek>) =>
  week.sent < ENOUGH && week.replyRate === null;

const doneIn = (week: ReturnType<typeof useWeek>) =>
  week.activity.filter((a) => KIND_ICONS[a.kind]);

/** Under Dates: how the week went; a tap shows the rest. */
export const ThisWeek = () => {
  const { t } = useT();
  const nav = useNav();
  const week = useWeek();
  const early = isEarly(week);
  if (early && !doneIn(week).length) return null;

  return (
    <Section title={t("week.title")}>
      <button
        type="button"
        onClick={() => nav.open({ screen: "week" })}
        className="bg-card shadow-soft hover:bg-muted flex items-center gap-2 rounded-3xl p-4 text-start transition-colors"
      >
        {early ? (
          <span className="flex-1 text-sm font-medium">
            {t("today.activity")}
          </span>
        ) : (
          <Stats week={week} />
        )}
        <Icons.ChevronRight
          aria-hidden
          className="text-muted-foreground size-4 shrink-0 rtl:rotate-180"
        />
      </button>
    </Section>
  );
};

/** Only what YOVLO did in chats; swipes of an older version stay out. */
const KIND_ICONS: Partial<Record<ActivityKind, typeof Icons.Send>> = {
  sent: Icons.Send,
  followUp: Icons.RotateCcw,
  invite: Icons.CalendarHeart,
  date: Icons.CalendarCheck,
};

/** The numbers, what works in your chats, and what went out. */
export const Week = () => {
  const { t, locale } = useT();
  const week = useWeek();
  const done = doneIn(week).slice(0, 20);

  return (
    <div className="flex flex-col gap-5">
      <ScreenHeader title={t("week.title")} />
      {isEarly(week) ? null : (
        <Card className="flex p-4">
          <Stats week={week} />
        </Card>
      )}
      <Coach />
      {week.openers.winners.length ? (
        <Section title={t("insights.workingDesc")}>
          <Card className="flex flex-col gap-3 p-4">
            {week.openers.winners.map((w) => (
              <p key={w} dir="auto" className="text-sm break-words">
                {w}
              </p>
            ))}
          </Card>
        </Section>
      ) : null}
      {done.length ? (
        <Section title={t("today.activity")}>
          <Card className="flex flex-col gap-3 p-4">
            {done.map((a) => {
              const Icon = KIND_ICONS[a.kind]!;
              return (
                <div
                  key={`${a.at}${a.kind}`}
                  className="flex items-center gap-3 text-sm"
                >
                  <Icon aria-hidden className="size-4 shrink-0" />
                  <span className="min-w-0 flex-1 truncate">
                    {t(`activity.${a.kind}`, { name: a.name })}
                  </span>
                  <span className="text-muted-foreground text-xs tabular-nums">
                    {ago(a.at, locale)}
                  </span>
                </div>
              );
            })}
          </Card>
        </Section>
      ) : null}
    </div>
  );
};
