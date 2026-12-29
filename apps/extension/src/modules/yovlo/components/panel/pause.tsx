import { useEffect, useState } from "react";

import { Button } from "@workspace/ui-web/button";
import { Icons } from "@workspace/ui-web/icons";

import { holdLeft } from "~/modules/yovlo/lib/auto-draft";
import {
  useAutoHold,
  useAutomation,
  useSettings,
  useT,
} from "~/modules/yovlo/lib/hooks";
import { hasAuto } from "~/modules/yovlo/lib/storage";
import { setPaused } from "~/modules/yovlo/lib/telemetry";

import type { PauseSource } from "~/modules/yovlo/lib/telemetry";

/** The message Autopilot is about to type, and the seconds left. */
export const useHold = () => {
  const hold = useAutoHold();
  const [now, setNow] = useState(Date.now);
  // Until the Tinder tab types it or the window goes stale: Cancel still
  // works at 0s (the tab checks again right before its click).
  const left = holdLeft(hold, now);

  useEffect(() => {
    if (!hold) return;
    // Shows within a tick of the window opening (an older `now` reads none).
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [hold]);

  return hold && left !== null ? { hold, left } : null;
};

/** One tap stops everything, one tap goes on. In words, never a bare icon. */
export const PauseButton = ({ from }: { from: PauseSource }) => {
  const { t } = useT();
  const { paused } = useAutomation();
  return (
    <Button
      variant={paused ? "default" : "outline"}
      className="h-11 shrink-0 gap-1.5 rounded-full px-4"
      onClick={() => void setPaused(!paused, from)}
    >
      {paused ? <Icons.Play /> : <Icons.Pause />}
      {t(paused ? "status.resume" : "status.pause")}
    </Button>
  );
};

/** On every page while YOVLO acts by itself or is paused, and only once. */
export const HeaderPause = ({
  hasResume = false,
}: {
  /** The page has its own Resume, next to what waits for it. */
  hasResume?: boolean;
}) => {
  const { actions } = useSettings();
  const { paused } = useAutomation();
  // The message about to go out has its own Pause, right beside it.
  const isHolding = useHold() !== null;
  if (paused ? hasResume : !hasAuto(actions) || isHolding) return null;
  return <PauseButton from="header" />;
};
