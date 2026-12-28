import { intlLocale } from "@workspace/shared/utils";

import { Card, Pill } from "~/modules/yovlo/components/panel/kit";
import { summarizeData } from "~/modules/yovlo/lib/data-summary";
import {
  useActivity,
  useConversations,
  useProfile,
  useSettings,
  useT,
  useTaste,
} from "~/modules/yovlo/lib/hooks";

import type { DataPlace } from "~/modules/yovlo/lib/data-summary";

/** What YOVLO holds and where it lives. Counts only: never names, chats or keys. */
export const YourData = ({ cloud }: { cloud: DataPlace }) => {
  const { t, locale } = useT();
  const settings = useSettings();
  const conversations = useConversations();
  const activity = useActivity();
  const profile = useProfile();
  const taste = useTaste();
  // Settings record which providers have a key saved (`keySet`); the keys stay in IndexedDB.
  const keyCount = Object.values(settings.providers).filter(
    (config) => config?.keySet || config?.key,
  ).length;

  const rows = summarizeData({
    conversations,
    activity,
    profile,
    taste,
    keyCount,
    cloud,
  });

  return (
    <Card className="flex flex-col gap-3">
      <span className="text-sm font-medium">{t("settings.data.title")}</span>
      {rows.map((row) => (
        <div
          key={row.kind}
          className="flex items-center justify-between gap-3 text-sm"
        >
          <span className="flex min-w-0 flex-1 flex-col">
            {t(`settings.data.${row.kind}`)}
            {/* The line above the list says what is only in this browser. */}
            {row.place === "device" ? null : (
              <span className="text-muted-foreground text-xs">
                {t(`settings.data.${row.place}`)}
              </span>
            )}
          </span>
          <Pill tone={row.count > 0 ? "primary" : "muted"}>
            {row.count > 0
              ? row.count.toLocaleString(intlLocale(locale))
              : t("settings.data.none")}
          </Pill>
        </div>
      ))}
    </Card>
  );
};
