import { pathsConfig } from "~/config/paths";
import { getTranslation } from "~/lib/i18n";
import { TurboLink } from "~/modules/common/turbo-link";
import { Fact } from "~/modules/marketing/home/fact";
import { textLink } from "~/modules/marketing/home/layout";

/** The Tinder risk in large type, before anything that sounds like a promise. */
export const Safety = async () => {
  const { t } = await getTranslation({ ns: "marketing" });

  return (
    <Fact
      id="safety"
      title={t("limits.title")}
      number={{ value: "10", label: t("landing.facts.cancel") }}
    >
      <p className="text-[clamp(20px,1.7vw,27px)] leading-[1.4] font-medium tracking-[-0.015em] text-pretty rtl:leading-[1.65] rtl:tracking-normal">
        {t("limits.body")}
      </p>
      <p className="text-muted-foreground text-pretty">{t("limits.control")}</p>
      <TurboLink href={pathsConfig.marketing.safety} className={textLink}>
        {t("limits.link")}
      </TurboLink>
    </Fact>
  );
};
