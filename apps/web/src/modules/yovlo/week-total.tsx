"use client";

import { useTranslation } from "@workspace/i18n";
import { intlLocale } from "@workspace/shared/utils";

import { dailyActivity } from "./daily-activity";
import { useBrowserTimeZone } from "./local-time";

import type { YovloActivityLog } from "./daily-activity";

/** One total for the last 7 days, in the user's own time zone. */
export function WeekTotal({
  activity,
  now,
  kind,
}: {
  activity: YovloActivityLog;
  now: number;
  kind: "sent" | "dates";
}) {
  const { i18n } = useTranslation("dashboard");
  const days = dailyActivity(activity, now, useBrowserTimeZone());

  return new Intl.NumberFormat(intlLocale(i18n.language)).format(
    days.reduce((sum, day) => sum + day[kind], 0),
  );
}
