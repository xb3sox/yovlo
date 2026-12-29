import { useTranslation } from "@workspace/i18n";
import { cn } from "@workspace/ui";

import type { BillingPlan } from "@workspace/billing";

/** What the plan's drafts send to an AI, word for word, one tap away. */
export const PlanData = ({
  planId,
  className,
}: {
  planId: BillingPlan;
  className?: string;
}) => {
  const { t } = useTranslation("billing");

  return (
    <details className={cn("text-muted-foreground text-sm", className)}>
      <summary className="hover:text-foreground w-fit cursor-pointer underline-offset-4 hover:underline">
        {t("plan.sent")}
      </summary>
      <p className="mt-2 text-pretty">{t(`plan.${planId}.description`)}</p>
    </details>
  );
};
