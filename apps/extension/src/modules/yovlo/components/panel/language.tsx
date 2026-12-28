import { config, LocaleLabel } from "@workspace/i18n";

import { useSetLocale, useT } from "~/modules/yovlo/lib/hooks";

import { Segmented } from "./kit";

/**
 * Both languages in view, each in its own name: one tap, no menu. Always left
 * to right, so the switch does not jump from under the pointer.
 */
export const LanguageToggle = () => {
  const { t, locale } = useT();
  const setLocale = useSetLocale();
  return (
    <div dir="ltr">
      <Segmented
        label={t("settings.language")}
        value={locale}
        onChange={(l) => void setLocale(l)}
        options={config.locales.map((l) => [
          l,
          <span key={l} lang={l}>
            {LocaleLabel[l]}
          </span>,
        ])}
      />
    </div>
  );
};
