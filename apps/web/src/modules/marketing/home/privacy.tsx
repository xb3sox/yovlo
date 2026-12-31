import { Icons } from "@workspace/ui-web/icons";

import { pathsConfig } from "~/config/paths";
import { getTranslation } from "~/lib/i18n";
import { TurboLink } from "~/modules/common/turbo-link";
import { leavesItems } from "~/modules/marketing/home/content";
import { Fact } from "~/modules/marketing/home/fact";
import { textLink } from "~/modules/marketing/home/layout";

export const Privacy = async () => {
  const { t } = await getTranslation({ ns: "marketing" });
  const rows = [
    [t("dataFlow.stays.title"), t("dataFlow.short.stays")],
    [t("dataFlow.ai"), t("dataFlow.short.ai")],
    [t("dataFlow.off"), t("dataFlow.short.off")],
  ];

  return (
    <Fact
      id="privacy"
      title={t("dataFlow.title")}
      number={{ value: "0", label: t("landing.facts.password") }}
    >
      <dl className="grid w-full gap-5">
        {rows.map(([name, body]) => (
          <div key={name}>
            <dt className="font-bold">{name}</dt>
            <dd className="text-muted-foreground text-pretty">{body}</dd>
          </div>
        ))}
      </dl>
      {/* Native <details>: opens and closes with no JavaScript (#290). */}
      <details className="group w-full">
        <summary className="focus-visible:ring-ring/50 flex min-h-11 w-fit cursor-pointer list-none items-center gap-2 rounded-md font-bold outline-none hover:underline focus-visible:ring-[3px] [&::-webkit-details-marker]:hidden">
          {t("dataFlow.more")}
          <Icons.ChevronDown
            aria-hidden="true"
            className="size-5 transition-transform group-open:rotate-180"
          />
        </summary>
        <div className="text-muted-foreground grid gap-3 pt-2 text-base">
          {leavesItems.map((item) => (
            <p key={item} className="text-pretty">
              {t(`dataFlow.leaves.items.${item}`)}
            </p>
          ))}
        </div>
      </details>
      <p className="text-pretty">{t("dataFlow.description")}</p>
      <TurboLink
        href={pathsConfig.marketing.legal("privacy-policy")}
        className={textLink}
      >
        {t("dataFlow.link")}
      </TurboLink>
    </Fact>
  );
};
