import { redirect } from "next/navigation";

import { handle } from "@workspace/api/utils";
import { isKey } from "@workspace/i18n";
import { intlLocale } from "@workspace/shared/utils";
import { buttonVariants } from "@workspace/ui-web/button";
import { Card } from "@workspace/ui-web/card";
import { Icons } from "@workspace/ui-web/icons";
import { Progress } from "@workspace/ui-web/progress";

import { pathsConfig } from "~/config/paths";
import { api } from "~/lib/api/server";
import { getSession } from "~/lib/auth/server";
import { getTranslation } from "~/lib/i18n";
import { getMetadata } from "~/lib/metadata";
import { PageHeader } from "~/modules/common/layout/dashboard/page-header";
import { TurboLink } from "~/modules/common/turbo-link";
import { UserOrganizationInvitationsBanner } from "~/modules/organization/invitations/user/user-organization-invitations";
import { SettingsGroup } from "~/modules/user/settings/rows";
import { YovloEmpty } from "~/modules/yovlo/empty";
import { KeepFresh } from "~/modules/yovlo/keep-fresh";
import { LocalTime } from "~/modules/yovlo/local-time";
import { summarize, weeklyConfirmed } from "~/modules/yovlo/summary";
import { YovloTrend } from "~/modules/yovlo/trend";
import { WeekTotal } from "~/modules/yovlo/week-total";

import type { YovloSyncInput } from "@workspace/api/schema";

export const generateMetadata = getMetadata({
  title: "common:home",
  description: "dashboard:user.yovlo.description",
});
const currentTime = () => Date.now();

export default async function UserPage() {
  const session = await getSession();
  if (!session?.user) return redirect(pathsConfig.auth.login);
  const [{ t }, snapshot, cloud] = await Promise.all([
    getTranslation({ ns: "dashboard" }),
    handle(api.yovlo.sync.$get)(),
    handle(api.yovlo.cloud.$get)(),
  ]);

  return (
    <div className="mx-auto grid w-full max-w-[640px] gap-6">
      <KeepFresh isLinked={!!snapshot} />
      <UserOrganizationInvitationsBanner />
      <div className="flex items-center justify-between gap-3">
        <PageHeader title="dashboard:user.yovlo.overview" />
        {!!snapshot && (
          <a
            href="https://tinder.com/app/recs"
            target="_blank"
            rel="noopener noreferrer"
            className={buttonVariants({
              variant: "outline",
              className: "shrink-0",
            })}
          >
            {t("user.yovlo.openTinder")}
            <Icons.ArrowUpRight aria-hidden className="size-4" />
          </a>
        )}
      </div>
      {snapshot ? (
        <Linked
          snapshot={snapshot}
          syncedAt={snapshot.syncedAt}
          hasTrend={cloud.cloudAi}
        />
      ) : (
        <YovloEmpty />
      )}
      <PlanRow
        plan={cloud.plan}
        // Plus writes without counting.
        freeDrafts={cloud.cloudAi ? null : cloud.freeDrafts}
      />
    </div>
  );
}

/** What the extension last sent: is it linked, how far, what is next. */
const Linked = async ({
  snapshot,
  syncedAt,
  hasTrend,
}: {
  snapshot: YovloSyncInput;
  syncedAt: string | number;
  hasTrend: boolean;
}) => {
  const { t, i18n } = await getTranslation({ ns: "dashboard" });
  const number = new Intl.NumberFormat(intlLocale(i18n.language));
  const now = currentTime();
  const { goal, confirmed, upcoming } = summarize(snapshot, now);
  const goalPct =
    goal && goal.targetDates > 0
      ? Math.min(100, Math.round((goal.datesDone / goal.targetDates) * 100))
      : null;

  return (
    <>
      <Card className="flex flex-row flex-wrap items-center gap-3 rounded-xl px-4 py-3 sm:px-5">
        <Icons.CheckCircle2
          aria-hidden
          className="text-success size-5 shrink-0"
        />
        <div className="me-auto min-w-0">
          <p className="text-sm font-medium">{t("user.yovlo.linked")}</p>
          <h2 className="text-muted-foreground text-xs">
            <LocalTime value={syncedAt} label="sync" />
          </h2>
        </div>
        <p className="text-muted-foreground basis-full text-xs">
          {t("user.yovlo.syncHint")}
        </p>
      </Card>

      <Card className="bg-primary text-primary-foreground grid gap-3 rounded-xl border-transparent p-5">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-sm font-semibold">
            {t(goal ? "user.yovlo.goal.title" : "user.yovlo.goal.total")}
          </h2>
          <span
            dir="ltr"
            className="text-4xl leading-none font-semibold tracking-tight tabular-nums"
          >
            {goal
              ? `${number.format(goal.datesDone)} / ${number.format(goal.targetDates)}`
              : number.format(confirmed)}
          </span>
        </div>
        {goalPct !== null && (
          <Progress
            className="[&_[data-slot=progress-indicator]]:bg-primary-foreground [&_[data-slot=progress-track]]:bg-primary-foreground/20"
            aria-label={t("user.yovlo.stats.goal.description")}
            value={goalPct}
          />
        )}
        <p className="text-xs">
          {goal ? (
            <LocalTime value={goal.deadline} kind="day" label="deadline" />
          ) : (
            t("user.yovlo.goal.noGoal")
          )}
        </p>
      </Card>

      <SettingsGroup title={t("user.yovlo.activity.period")}>
        <dl className="grid grid-cols-2 divide-x rtl:divide-x-reverse">
          {(["sent", "dates"] as const).map((key) => (
            <div key={key} className="flex flex-col-reverse gap-1 p-4 sm:px-5">
              <dt className="text-muted-foreground text-xs">
                {t(`user.yovlo.stats.${key}.title`)}
              </dt>
              <dd className="text-2xl leading-tight font-semibold tabular-nums">
                <WeekTotal activity={snapshot.activity} now={now} kind={key} />
              </dd>
            </div>
          ))}
        </dl>
      </SettingsGroup>

      <SettingsGroup title={t("user.yovlo.upcoming.title")}>
        {upcoming.length ? (
          <ul className="max-h-60 divide-y overflow-y-auto">
            {upcoming.map((date, index) => (
              <li
                key={`${date.at}-${date.when}-${index}`}
                className="flex min-h-14 flex-wrap items-center justify-between gap-x-3 px-4 py-3 text-sm sm:px-5"
              >
                <span className="font-medium">
                  {date.when && <LocalTime value={date.when} />}
                </span>
                <span
                  className={
                    date.stage === "confirmed"
                      ? "text-success"
                      : "text-muted-foreground"
                  }
                >
                  {t(
                    date.stage === "confirmed"
                      ? "user.yovlo.upcoming.confirmed"
                      : "user.yovlo.upcoming.proposed",
                  )}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground px-4 py-4 text-sm sm:px-5">
            {t("user.yovlo.upcoming.empty")}
          </p>
        )}
      </SettingsGroup>

      {hasTrend && <YovloTrend weeks={weeklyConfirmed(snapshot.dates, now)} />}
    </>
  );
};

/** The plan and what is left of it, linked or not. */
const PlanRow = async ({
  plan,
  freeDrafts,
}: {
  plan: string;
  freeDrafts: number | null;
}) => {
  const { t, i18n } = await getTranslation({
    ns: ["dashboard", "billing", "common"],
  });
  const name = `plan.${plan}.name`;

  return (
    <SettingsGroup title={t("billing:settings.yourPlan.title")}>
      <TurboLink
        href={pathsConfig.dashboard.user.settings.billing}
        className="hover:bg-muted/50 focus-visible:ring-ring flex min-h-14 items-center gap-3 px-4 py-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset sm:px-5"
      >
        <span className="me-auto font-medium">
          {isKey(name, i18n, "billing") ? t(`billing:${name}`) : plan}
        </span>
        {freeDrafts !== null && (
          <span className="text-muted-foreground">
            {t("user.yovlo.freeDrafts", {
              value: new Intl.NumberFormat(intlLocale(i18n.language)).format(
                freeDrafts,
              ),
            })}
          </span>
        )}
        <Icons.ChevronRight
          aria-hidden
          className="text-muted-foreground size-4 shrink-0 rtl:rotate-180"
        />
      </TurboLink>
    </SettingsGroup>
  );
};
