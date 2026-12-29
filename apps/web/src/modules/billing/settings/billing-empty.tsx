"use client";

import { BillingPlan, isPlusOnSale } from "@workspace/billing";
import { useTranslation } from "@workspace/i18n";
import { Badge } from "@workspace/ui-web/badge";
import { buttonVariants } from "@workspace/ui-web/button";
import { Card } from "@workspace/ui-web/card";
import { Icons } from "@workspace/ui-web/icons";

import { pathsConfig } from "~/config/paths";
import { PlanData } from "~/modules/billing/plan-data";
import { TurboLink } from "~/modules/common/turbo-link";

/** Nothing bought yet: the plan they have, and the one they could have. */
export const BillingEmpty = () => {
  const { t } = useTranslation(["common", "billing"]);

  return (
    <>
      <Card className="grid w-full max-w-2xl gap-4 rounded-xl p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">
            {t(`billing:plan.${BillingPlan.FREE}.name`)}
          </h2>
          <Badge variant="success" className="rounded-md">
            {t("billing:settings.yourPlan.title")}
          </Badge>
        </div>
        <p className="text-sm">{t(`billing:plan.${BillingPlan.FREE}.short`)}</p>
        <PlanData planId={BillingPlan.FREE} />
      </Card>
      <Card className="border-primary/25 grid w-full max-w-2xl gap-4 rounded-xl p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">
            {t(`billing:plan.${BillingPlan.PREMIUM}.name`)}
          </h2>
          <span className="text-muted-foreground text-sm">
            {t(isPlusOnSale() ? "upgrade" : "billing:comingLater")}
          </span>
        </div>
        <p className="text-sm">
          {t(`billing:plan.${BillingPlan.PREMIUM}.short`)}
        </p>
        <p className="flex items-start gap-2 text-sm">
          <Icons.Check className="size-4.5 shrink-0" aria-hidden />
          {t("billing:feature.weeklyDates")}
        </p>
        <PlanData planId={BillingPlan.PREMIUM} />
        <TurboLink
          href={pathsConfig.marketing.pricing}
          className={buttonVariants({ className: "w-full" })}
        >
          {t("billing:pricing.label")}
        </TurboLink>
      </Card>
    </>
  );
};
