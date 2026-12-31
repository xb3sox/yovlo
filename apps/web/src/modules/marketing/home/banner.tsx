import Image from "next/image";

import { Icons } from "@workspace/ui-web/icons";

import { appConfig } from "~/config/app";
import { getTranslation } from "~/lib/i18n";
import { HomeAction } from "~/modules/marketing/home/action";
import { Scene } from "~/modules/marketing/home/bubble";
import { DrawnTitle } from "~/modules/marketing/home/drawn";
import s from "~/modules/marketing/home/home.module.css";
import { DateInk } from "~/modules/marketing/home/ink";
import { JoinForm } from "~/modules/marketing/home/join-form";
import { Thread } from "~/modules/marketing/home/thread";

/** The date: the line ends as a heart. Then the waitlist, or the stores. */
export const Banner = async () => {
  const { t } = await getTranslation({ ns: ["marketing", "extension"] });
  const isOut = appConfig.stores.length > 0;

  return (
    <Scene id="banner" side="them" className={s.close}>
      <Thread kind="close" />
      <div data-part="title">
        <DrawnTitle text={t("marketing:landing.close.title")} />
      </div>
      {isOut ? (
        <div className={s.join}>
          <HomeAction />
          <p className={s.under}>{t("marketing:cta.description")}</p>
        </div>
      ) : (
        <div className={s.join}>
          <div className={s.joinDraft}>
            <small>
              <Icons.Pencil aria-hidden="true" />
              {t("extension:chat.draftUnsent")}
            </small>
            <p>{t("marketing:cta.draft")}</p>
          </div>
          <div className={s.joinCard}>
            <JoinForm>
              <HomeAction />
            </JoinForm>
          </div>
          <p className={s.under}>{t("marketing:landing.close.note")}</p>
        </div>
      )}
      <div aria-hidden="true" data-part="date" className={s.date}>
        <span />
        <Image
          src="/images/home/date.webp"
          alt=""
          width={1500}
          height={1000}
          sizes="(max-width: 760px) 128vw, max(1120px, 78vw)"
        />
        <DateInk />
      </div>
    </Scene>
  );
};
