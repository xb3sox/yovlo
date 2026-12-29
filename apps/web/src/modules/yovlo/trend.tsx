import { intlLocale } from "@workspace/shared/utils";

import { getTranslation } from "~/lib/i18n";
import { SettingsGroup } from "~/modules/user/settings/rows";

import { TrendChart } from "./trend-chart";

import type { weeklyConfirmed } from "./summary";

/** Confirmed dates week by week: part of YOVLO Plus. */
export const YovloTrend = async ({
  weeks,
}: {
  weeks: ReturnType<typeof weeklyConfirmed>;
}) => {
  const { t, i18n } = await getTranslation({ ns: "dashboard" });
  const number = new Intl.NumberFormat(intlLocale(i18n.language));
  const total = weeks.reduce((sum, week) => sum + week.count, 0);

  return (
    <SettingsGroup title={t("user.yovlo.trend.title")}>
      <div className="grid min-w-0 gap-3 p-4 sm:p-5">
        <p className="text-muted-foreground text-xs">
          {t(`user.yovlo.trend.${total ? "description" : "empty"}`, {
            weeks: number.format(weeks.length),
          })}
        </p>
        {total > 0 && (
          <TrendChart title={t("user.yovlo.trend.title")} weeks={weeks} />
        )}
      </div>
    </SettingsGroup>
  );
};
