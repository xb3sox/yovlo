import { isPlusOnSale } from "@workspace/billing";
import { Icons } from "@workspace/ui-web/icons";

import { getTranslation } from "~/lib/i18n";
import { faqQuestions, getFaqAnswer } from "~/modules/marketing/home/content";
import { Fact } from "~/modules/marketing/home/fact";

export const Faq = async () => {
  const { t } = await getTranslation({ ns: "marketing" });

  return (
    <Fact id="faq" title={t("faq.title")}>
      {/* Native <details>: opens and closes with no JavaScript (#290). */}
      <div className="w-full divide-y border-y">
        {faqQuestions.map((key) => (
          <details key={key} className="group">
            <summary className="focus-visible:ring-ring/50 flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 rounded-md py-4 text-start font-bold outline-none hover:underline focus-visible:ring-[3px] [&::-webkit-details-marker]:hidden">
              {t(`faq.question.${key}.question`)}
              <Icons.ChevronDown
                aria-hidden="true"
                className="text-muted-foreground size-5 shrink-0 transition-transform group-open:rotate-180"
              />
            </summary>
            <p className="text-muted-foreground pb-5 text-pretty">
              {t(getFaqAnswer(key, isPlusOnSale()))}
            </p>
          </details>
        ))}
      </div>
    </Fact>
  );
};
