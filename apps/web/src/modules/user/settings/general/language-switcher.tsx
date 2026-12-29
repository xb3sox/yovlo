"use client";

import { useContext } from "react";

import { useTranslation } from "@workspace/i18n";

import { LocaleToggle } from "~/modules/common/i18n/locale-toggle";

import { SettingsDraftContext } from "../draft-state";
import { SettingsRow } from "../rows";

export const LanguageSwitcher = () => {
  const { t } = useTranslation(["common", "dashboard"]);
  // Changing it draws the page anew: what is typed would be gone.
  const { isHeld } = useContext(SettingsDraftContext);

  return (
    <SettingsRow label={t("language.label")} className="flex-wrap">
      <LocaleToggle disabled={isHeld} />
      {isHeld ? (
        <p className="text-muted-foreground basis-full text-xs">
          {t("dashboard:user.yovlo.settingsSections.languageLocked")}
        </p>
      ) : null}
    </SettingsRow>
  );
};
