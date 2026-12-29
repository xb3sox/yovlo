"use client";

import { useCallback, useMemo, useState } from "react";

import { useTranslation } from "@workspace/i18n";
import { cn } from "@workspace/ui";
import { Switch } from "@workspace/ui-web/switch";

import { SettingsDetails } from "../../rows";
import { RequirePassword } from "../require-password";
import { BackupCodesTile } from "./backup-codes/backup-codes";
import { useBackupCodes } from "./backup-codes/use-backup-codes";
import { TotpModal, TotpTile } from "./totp/totp";
import { useTotp } from "./totp/use-totp";
import { useTwoFactor } from "./use-two-factor";

import type { PasswordPayload } from "@workspace/auth";

export const TwoFactorAuthentication = () => {
  const { t } = useTranslation(["auth", "common"]);
  const [twoFactorOpen, setTwoFactorOpen] = useState(false);
  const [totpOpen, setTotpOpen] = useState(false);

  const { setUri } = useTotp();
  const { setCodes } = useBackupCodes();

  const { enabled, enable, disable } = useTwoFactor();

  const onEnable = useCallback(
    async (data: PasswordPayload) => {
      const response = await enable.mutateAsync(data);

      if (response.method !== "totp") {
        return;
      }

      setUri(response.totpURI);
      setCodes(response.backupCodes);
      setTwoFactorOpen(false);
      setTotpOpen(true);
    },
    [enable, setUri, setCodes, setTwoFactorOpen, setTotpOpen],
  );

  const onDisable = useCallback(
    async (data: PasswordPayload) => {
      await disable.mutateAsync(data);
    },
    [disable],
  );

  return (
    <SettingsDetails
      title={t("account.twoFactor.title")}
      value={t(enabled ? "enabled" : "disabled")}
      description={t("account.twoFactor.description")}
    >
      <div className="flex items-center justify-between gap-4 rounded-md border p-4">
        <span className="text-sm font-medium">
          {t("account.twoFactor.title")}
        </span>
        <TwoFactorSwitch
          onSubmit={enabled ? onDisable : onEnable}
          open={twoFactorOpen}
          onOpenChange={setTwoFactorOpen}
        />
      </div>
      <TotpModal open={totpOpen} onOpenChange={setTotpOpen} />
      {enabled ? (
        <>
          <TotpTile />
          <BackupCodesTile />
        </>
      ) : null}
    </SettingsDetails>
  );
};

const TwoFactorSwitch = ({
  open,
  onOpenChange,
  onSubmit,
}: {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onSubmit: (data: PasswordPayload) => Promise<void>;
}) => {
  const { t } = useTranslation(["common", "auth"]);

  const { enabled } = useTwoFactor();

  const key = useMemo(() => {
    return enabled ? "disable" : "enable";
  }, [enabled]);

  return (
    <RequirePassword
      nativeButton={false}
      onConfirm={onSubmit}
      open={open}
      onOpenChange={onOpenChange}
      title={t(`account.twoFactor.${key}.title`)}
      description={t(`account.twoFactor.${key}.description`)}
      cta={t(key)}
      render={
        <Switch
          checked={enabled}
          role="switch"
          aria-checked={enabled}
          aria-label={t("account.twoFactor.title")}
          className={cn({
            "bg-input": !enabled,
            "bg-primary": enabled,
          })}
        />
      }
    />
  );
};
