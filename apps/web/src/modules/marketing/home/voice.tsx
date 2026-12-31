import Image from "next/image";

import { getTranslation } from "~/lib/i18n";
import { Scene } from "~/modules/marketing/home/bubble";
import { DrawnTitle } from "~/modules/marketing/home/drawn";
import s from "~/modules/marketing/home/home.module.css";
import { PersonInk } from "~/modules/marketing/home/ink";
import { Thread } from "~/modules/marketing/home/thread";
import { VoicePicker } from "~/modules/marketing/home/voice-picker";

const accents = ["one", "two", "three", "four"] as const;

/** The same invitation in four accents. Nothing changes until it is asked. */
export const Voice = async () => {
  const { t } = await getTranslation({ ns: ["marketing", "extension"] });

  return (
    <Scene id="voice" side="them" className={s.voice}>
      <Thread kind="voice" />
      <div data-part="title" className={s.voiceTitle}>
        <DrawnTitle text={t("marketing:landing.voice.title")} />
        <p>{t("marketing:landing.voice.body")}</p>
      </div>
      <VoicePicker
        label={t("marketing:landing.voice.label")}
        unsent={t("extension:chat.draftUnsent")}
        accents={accents.map((key) => ({
          name: t(`marketing:landing.voice.accents.${key}.name`),
          text: t(`marketing:landing.voice.accents.${key}.text`),
        }))}
      />
      <div aria-hidden="true" className={s.voicePerson}>
        <Image
          src="/images/home/noa.webp"
          alt=""
          width={780}
          height={780}
          sizes="(max-width: 900px) 72vw, 28vw"
        />
        <PersonInk name="noa" />
      </div>
    </Scene>
  );
};
