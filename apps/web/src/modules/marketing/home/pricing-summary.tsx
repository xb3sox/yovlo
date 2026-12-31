import { isPlusOnSale } from "@workspace/billing";

import { pathsConfig } from "~/config/paths";
import { getTranslation } from "~/lib/i18n";
import { TurboLink } from "~/modules/common/turbo-link";
import { Fact } from "~/modules/marketing/home/fact";
import { textLink } from "~/modules/marketing/home/layout";

/**
 * Server-rendered price summary for the landing page. The interactive pricing
 * (regional prices, intervals, checkout) lives on /pricing, so the landing
 * page ships none of its JavaScript (#290).
 */
export const PricingSummary = async () => {
  const { t } = await getTranslation({ ns: ["billing", "marketing"] });

  return (
    <Fact
      id="pricing"
      title={t("marketing:pricingSummary.title")}
      number={{ value: "20", label: t("marketing:landing.facts.drafts") }}
    >
      <p>{t("marketing:pricingSummary.body")}</p>
      <p>{t("marketing:pricingSummary.free")}</p>
      {isPlusOnSale() ? (
        <p>
          <b>{t("billing:plan.premium.name")}</b>{" "}
          {t("billing:plan.premium.short")}{" "}
          {t("billing:plan.premium.description")}
        </p>
      ) : (
        <p className="text-muted-foreground">
          {t("marketing:pricingSummary.later")}
        </p>
      )}
      <TurboLink href={pathsConfig.marketing.pricing} className={textLink}>
        {t("marketing:pricingSummary.link")}
      </TurboLink>
    </Fact>
  );
};
