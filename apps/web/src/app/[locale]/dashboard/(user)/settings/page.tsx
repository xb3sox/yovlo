import { redirect } from "next/navigation";

import { authConfig } from "~/config/auth";
import { pathsConfig } from "~/config/paths";
import { getSession } from "~/lib/auth/server";
import { getTranslation } from "~/lib/i18n";
import { getMetadata } from "~/lib/metadata";
import { PageHeader } from "~/modules/common/layout/dashboard/page-header";
import { TurboLink } from "~/modules/common/turbo-link";
import { DeleteAccount } from "~/modules/user/settings/general/delete-account";
import { EditAvatar } from "~/modules/user/settings/general/edit-avatar";
import { EditEmail } from "~/modules/user/settings/general/edit-email";
import { EditName } from "~/modules/user/settings/general/edit-name";
import { LanguageSwitcher } from "~/modules/user/settings/general/language-switcher";
import { SettingsGroup } from "~/modules/user/settings/rows";
import { Accounts } from "~/modules/user/settings/security/accounts";
import { EditPassword } from "~/modules/user/settings/security/edit-password";
import { Passkeys } from "~/modules/user/settings/security/passkeys";
import { Sessions } from "~/modules/user/settings/security/sessions";
import { TwoFactorAuthentication } from "~/modules/user/settings/security/two-factor/two-factor";

export const generateMetadata = getMetadata({
  title: "auth:account.settings.title",
  description: "auth:account.settings.header.description",
});

/** Every account setting, once. Plans and payments are on the billing page. */
export default async function SettingsPage() {
  const session = await getSession();

  if (!session?.user) {
    return redirect(pathsConfig.auth.login);
  }

  const { user } = session;
  const { t } = await getTranslation({ ns: ["dashboard", "common"] });

  return (
    <div className="mx-auto grid w-full max-w-[640px] gap-6">
      <PageHeader title="auth:account.settings.title" />
      <SettingsGroup title={t("user.yovlo.settingsSections.profile")}>
        <EditAvatar user={user} />
        <EditName user={user} />
        <EditEmail user={user} />
        <LanguageSwitcher />
      </SettingsGroup>
      <SettingsGroup title={t("user.yovlo.settingsSections.signIn")}>
        <EditPassword />
        <TwoFactorAuthentication />
        {authConfig.providers.passkey && <Passkeys />}
        <Accounts />
        <Sessions />
      </SettingsGroup>
      <SettingsGroup title={t("user.yovlo.settingsSections.account")}>
        <TurboLink
          href={pathsConfig.marketing.contact}
          className="hover:bg-muted/50 focus-visible:ring-ring flex min-h-16 items-center px-4 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-inset sm:px-5"
        >
          {t("common:support")}
        </TurboLink>
        <DeleteAccount user={user} />
      </SettingsGroup>
    </div>
  );
}
