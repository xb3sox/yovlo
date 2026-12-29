import { useQuery, useQueryClient } from "@tanstack/react-query";
import { browser } from "wxt/browser";
import { storage } from "wxt/utils/storage";

import { toLocale } from "~/modules/yovlo/lib/i18n";

const QUERY_KEY = "locale";

/** The language the user picked, kept in extension storage (no cookies). */
const LOCALE_KEY = "local:uiLocale";

interface StoredSettings {
  locale?: string;
}

export const getLocale = async () => {
  const picked = await storage.getItem<string>(LOCALE_KEY).catch(() => null);
  if (picked) return toLocale(picked);
  // Before this key existed, YOVLO mirrored the choice into its settings.
  const settings = await storage
    .getItem<StoredSettings>("local:settings")
    .catch(() => null);
  return toLocale(settings?.locale ?? browser.i18n.getUILanguage());
};

export const useLocale = () => {
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: [QUERY_KEY],
    queryFn: getLocale,
  });

  const change = async (locale: string) => {
    await storage.setItem(LOCALE_KEY, locale);
    await queryClient.invalidateQueries({ queryKey: [QUERY_KEY] });
  };

  return { data, isLoading, change };
};
