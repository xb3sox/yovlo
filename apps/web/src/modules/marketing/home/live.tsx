import { getTranslation } from "~/lib/i18n";
import { Scene } from "~/modules/marketing/home/bubble";
import { sampleDate } from "~/modules/marketing/home/content";
import { Drawn } from "~/modules/marketing/home/drawn";
import { Film } from "~/modules/marketing/home/film";
import { filmSteps } from "~/modules/marketing/home/film-script";
import s from "~/modules/marketing/home/home.module.css";
import { Thread } from "~/modules/marketing/home/thread";

import type { FilmMode } from "~/modules/marketing/home/film-script";

/** How it works: one chat, from their message to a date. */
export const Live = async () => {
  const { t, i18n } = await getTranslation({ ns: ["marketing", "extension"] });
  const name = t("marketing:landing.chat.name");
  const chat = (key: ChatKey) => t(`marketing:landing.chat.${key}`);
  const stepsOf = (mode: FilmMode) => {
    const [write, draft, send, agree] = filmSteps.map((step) => ({
      title: t(`marketing:landing.live.steps.${mode}.${step}.title`),
      body: t(`marketing:landing.live.steps.${mode}.${step}.body`),
    }));
    const none = { title: "", body: "" };
    return {
      write: write ?? none,
      draft: draft ?? none,
      send: send ?? none,
      agree: agree ?? none,
    };
  };

  return (
    <Scene id="how" side="me" className={s.live}>
      <Thread kind="live" />
      <Film
        title={<Drawn text={t("marketing:landing.live.title")} isLight />}
        titles={{
          you: <Drawn text={t("marketing:landing.live.you")} />,
          auto: <Drawn text={t("marketing:landing.live.auto")} />,
        }}
        labels={{
          modes: t("marketing:landing.live.modes"),
          you: t("marketing:landing.live.modeYou"),
          auto: t("extension:mode.autopilot"),
          play: t("marketing:landing.live.play"),
          pause: t("marketing:landing.live.pause"),
        }}
        notes={{
          sample: t("marketing:landing.live.sample"),
          risk: t("marketing:landing.live.risk"),
        }}
        steps={{ you: stepsOf("you"), auto: stepsOf("auto") }}
        words={{
          name,
          first: chat("first"),
          mine: chat("mine"),
          last: chat("last"),
          draft: chat("draft"),
          why: chat("why"),
          loves: chat("loves"),
          free: chat("free"),
          yes: chat("yes"),
          autoDraft: chat("autoDraft"),
          autoYes: chat("autoYes"),
          invite: chat("invite"),
          place: chat("place"),
          with: chat("with"),
          confirmed: chat("confirmed"),
          when: sampleDate(i18n.language, {
            weekday: "long",
            hour: "numeric",
            minute: "2-digit",
          }),
          met: t("marketing:landing.live.met"),
          tab: t("marketing:landing.live.tab"),
          type: t("marketing:landing.live.type"),
          cursor: t("marketing:landing.live.cursor"),
          confirm: t("extension:chat.confirm"),
          remembers: t("extension:chat.remembers"),
          draftUnsent: t("extension:chat.draftUnsent"),
          inviteUnsent: t("extension:plan.invitationUnsent"),
          redo: t("extension:chat.redo"),
          ask: t("extension:chat.ask"),
          send: t("extension:chat.send"),
          sendInvite: t("extension:chat.sendInvite"),
          waiting: t("extension:chat.waitingFor", { name }),
          next: t("extension:chat.nextStep", {
            step: t("extension:chat.step.askOut"),
          }),
          cancel: t("extension:chat.autoHold.cancel"),
          hold: Array.from({ length: 10 }, (_, i) =>
            t("extension:chat.autoHold.title", { name, seconds: 10 - i }),
          ),
        }}
      />
    </Scene>
  );
};

type ChatKey =
  | "first"
  | "mine"
  | "last"
  | "draft"
  | "why"
  | "loves"
  | "free"
  | "yes"
  | "autoDraft"
  | "autoYes"
  | "invite"
  | "place"
  | "with"
  | "confirmed";
