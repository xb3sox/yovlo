import { useState } from "react";

import { useYovloFlags } from "~/modules/yovlo/lib/flags";
import {
  useLikeState,
  useSettings,
  useT,
  useTinderOpen,
} from "~/modules/yovlo/lib/hooks";
import { DAILY_LIKES, likesToday } from "~/modules/yovlo/lib/likes";
import { storage } from "~/modules/yovlo/lib/storage";

import { AutoConfirm, Card, SwitchRow } from "./kit";

/** Outside the component, so it runs once and not on every render. */
const showAll = (box: HTMLElement | null) =>
  box?.scrollIntoView?.({ block: "center" });

/** The one switch for automatic likes: off until the user says yes here. */
export const LikeForMe = () => {
  const { t } = useT();
  const { automation } = useYovloFlags();
  const { actions } = useSettings();
  const state = useLikeState();
  const isTinderClosed = useTinderOpen() === false;
  const [isAsking, setIsAsking] = useState(false);
  if (!automation) return null;

  const isOn = actions.like === "auto";
  const status = isTinderClosed ? "waiting" : state.status;

  const turnOn = async () => {
    setIsAsking(false);
    // A fresh yes looks again, also after Tinder ran out of likes.
    await storage.setLikeState({ status: "waiting", likesOutUntil: 0 });
    await storage.setSettings({
      actions: { ...actions, like: "auto" },
      riskAccepted: true,
    });
  };

  const change = (on: boolean) => {
    if (on) return setIsAsking(true);
    setIsAsking(false);
    const { like: _like, ...rest } = actions;
    void storage.setSettings({ actions: rest });
  };

  return (
    <Card className="flex flex-col gap-3">
      <SwitchRow
        id="like-for-me"
        label={t("like.title")}
        desc={
          isOn ? (
            <>
              {t("like.count", {
                n: likesToday(state).likes,
                max: DAILY_LIKES,
              })}
              {status === "running" ? null : ` · ${t(`like.${status}`)}`}
            </>
          ) : (
            t("like.desc", { max: DAILY_LIKES })
          )
        }
        checked={isOn || isAsking}
        onCheckedChange={change}
      />
      {isAsking && !isOn ? (
        // The bottom bar would cover the risk and its button.
        <div ref={showAll}>
          <AutoConfirm
            label={t("like.title")}
            warn={t("like.warn", { max: DAILY_LIKES })}
            cta={t("mode.autoOn")}
            onConfirm={() => void turnOn()}
            onCancel={() => setIsAsking(false)}
          />
        </div>
      ) : null}
    </Card>
  );
};
