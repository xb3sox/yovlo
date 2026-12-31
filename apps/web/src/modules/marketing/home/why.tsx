import Image from "next/image";

import { getTranslation } from "~/lib/i18n";
import { Scene } from "~/modules/marketing/home/bubble";
import { Drawn, DrawnTitle } from "~/modules/marketing/home/drawn";
import s from "~/modules/marketing/home/home.module.css";
import { ART } from "~/modules/marketing/home/ink";
import { Thread } from "~/modules/marketing/home/thread";

const cards = ["dry", "late", "silent", "stuck"] as const;

/** Why chats die: a real thing, with what is missing drawn on it. */
export const Why = async () => {
  const { t } = await getTranslation({ ns: "marketing" });

  return (
    <Scene id="why" side="them" className={s.why}>
      <Thread kind="why" />
      <div className={s.whyGrid}>
        <div data-part="title" className={s.whyTitle}>
          <DrawnTitle text={t("landing.why.title")} />
        </div>
        <ol data-part="cards" className={s.cards}>
          {cards.map((key) => (
            <li key={key} data-card={key} className={s.card}>
              <div>
                <h3>
                  <Drawn text={t(`landing.why.cards.${key}.title`)} />
                </h3>
                <p>{t(`landing.why.cards.${key}.body`)}</p>
                <p className={s.fix}>{t(`landing.why.cards.${key}.fix`)}</p>
              </div>
              <Art name={key} />
            </li>
          ))}
        </ol>
      </div>
    </Scene>
  );
};

const Art = ({ name }: { name: keyof typeof ART }) => {
  const { photo, box, ink } = ART[name];
  const [x, y, width, height] = box;

  return (
    <div
      aria-hidden="true"
      className={s.art}
      style={{ aspectRatio: `${width} / ${height}` }}
    >
      <Image
        src={`/images/home/${photo.name}.webp`}
        alt=""
        width={photo.width}
        height={photo.height}
        sizes="(max-width: 900px) 80vw, 45vw"
        style={{
          left: share(-x, width),
          top: share(-y, height),
          width: share(photo.width, width),
        }}
      />
      <svg viewBox={box.join(" ")} className={s.ink}>
        {ink}
      </svg>
    </div>
  );
};

const share = (part: number, whole: number) => `${(part / whole) * 100}%`;
