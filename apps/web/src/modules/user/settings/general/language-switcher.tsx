"use client";

import { useTranslation } from "@workspace/i18n";

import { LocaleToggle } from "~/modules/common/i18n/locale-toggle";
import {
  SettingsCard,
  SettingsCardContent,
  SettingsCardDescription,
  SettingsCardHeader,
  SettingsCardTitle,
} from "~/modules/common/layout/dashboard/settings-card";

export const LanguageSwitcher = ({
  compact = false,
  disabled = false,
}: {
  compact?: boolean;
  disabled?: boolean;
}) => {
  const { t } = useTranslation("common");

  return (
    <SettingsCard
      className={
        compact
          ? "sm:grid sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:items-center sm:gap-x-4"
          : undefined
      }
    >
      <SettingsCardHeader>
        <SettingsCardTitle>{t("language.label")}</SettingsCardTitle>
        <SettingsCardDescription>{t("language.info")}</SettingsCardDescription>
      </SettingsCardHeader>

      <SettingsCardContent className={compact ? "min-w-0" : undefined}>
        <div className="max-w-xs">
          <LocaleToggle disabled={disabled} />
        </div>
      </SettingsCardContent>
    </SettingsCard>
  );
};
