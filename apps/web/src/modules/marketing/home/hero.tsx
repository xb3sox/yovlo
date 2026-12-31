import Image from "next/image";

import { cn } from "@workspace/ui";

import { getLocale, getTranslation } from "~/lib/i18n";
import { HomeAction } from "~/modules/marketing/home/action";
import { Scene } from "~/modules/marketing/home/bubble";
import { HeroBubble } from "~/modules/marketing/home/hero-bubble";
import heroWords from "~/modules/marketing/home/hero-words.json";
import s from "~/modules/marketing/home/home.module.css";
import { PersonInk } from "~/modules/marketing/home/ink";
import { Thread } from "~/modules/marketing/home/thread";

import type { CSSProperties } from "react";
import type { Person } from "~/modules/marketing/home/ink";

interface HeroWord {
  text: string;
  width: number;
  path: string;
  /** The short form a stretching word starts from. */
  from?: string;
  fromWidth?: number;
  /** Arabic has a wide and a slim first word; phones take the slim one. */
  only?: string;
}

const HEADLINE: Record<"ar" | "en", HeroWord[][]> = heroWords;

/** Two pairs, one on each side of the message. */
const CAST = [
  { left: "omar", right: "lea" },
  { left: "noa", right: "sami" },
] as const satisfies { left: Person; right: Person }[];

const PORTRAIT_SIZES = "(max-width: 900px) 64vw, 29vw";

export const Hero = async () => {
  const { t } = await getTranslation({ ns: ["marketing", "extension"] });

  return (
    <Scene id="hero" side="me" className={s.hero}>
      <Thread kind="hero" />
      <HeroBubble
        sizes={PORTRAIT_SIZES}
        words={{
          draft: t("extension:chat.draftUnsent"),
          sent: t("marketing:landing.chat.sent"),
          send: t("extension:chat.send"),
          again: t("marketing:landing.chat.again"),
          reply: t("marketing:landing.chat.yes"),
        }}
      >
        <span aria-hidden="true" className={s.wash} />
        <span aria-hidden="true" data-side="left" className={s.sun} />
        <span aria-hidden="true" data-side="right" className={s.sun} />
        <Headline />
        {CAST.map((people, pair) =>
          (["left", "right"] as const).map((side) => (
            <Portrait
              key={people[side]}
              name={people[side]}
              side={side}
              pair={pair}
            />
          )),
        )}
        <div data-part="base" className={s.base}>
          <p className={s.lede}>{t("marketing:hero.lede")}</p>
          <HomeAction />
          <p className={s.under}>{t("marketing:hero.under")}</p>
          <p className={s.legal}>{t("marketing:disclaimer")}</p>
        </div>
      </HeroBubble>
    </Scene>
  );
};

/** The headline, in shapes. Two Arabic words stretch the way a pen would. */
const Headline = async () => {
  const locale = await getLocale();
  const { t } = await getTranslation({ ns: "marketing" });
  const text = `${t("hero.headline.lead")} ${t("hero.headline.accent")}`;
  const lines = HEADLINE[locale === "ar" ? "ar" : "en"];

  return (
    <h1 data-part="headline" className={s.headline}>
      <span className="sr-only">{text}</span>
      {lines.map((line, i) => (
        <span key={i} aria-hidden="true" className={s.headLine}>
          {line.map((word) => (
            <svg
              key={word.path}
              className={cn(
                s.word,
                word.only && (word.only === "wide" ? s.wide : s.slim),
              )}
              style={{ width: `${word.width / 1000}em` }}
              viewBox={`0 -780 ${word.width} 1000`}
            >
              <path
                d={word.path}
                className={word.from ? s.stretch : undefined}
                style={
                  word.from && word.fromWidth
                    ? ({
                        "--from": `path("${word.from}")`,
                        "--to": `path("${word.path}")`,
                        "--shift": `${word.width - word.fromWidth}px`,
                      } as CSSProperties)
                    : undefined
                }
              />
            </svg>
          ))}
        </span>
      ))}
    </h1>
  );
};

const Portrait = ({
  name,
  side,
  pair,
}: {
  name: Person;
  side: "left" | "right";
  pair: number;
}) => (
  <div
    aria-hidden="true"
    data-part={pair ? undefined : side === "left" ? "who-l" : "who-r"}
    data-side={side}
    data-pair={pair}
    className={s.person}
  >
    <div>
      <Image
        src={`/images/home/${name}.webp`}
        alt=""
        width={780}
        height={780}
        sizes={PORTRAIT_SIZES}
        loading={pair ? "lazy" : "eager"}
        fetchPriority={pair ? "auto" : "high"}
        className={cn(name === "omar" && s.cutOmar)}
      />
      <PersonInk name={name} />
    </div>
  </div>
);
