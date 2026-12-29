import { render } from "@react-email/render";

import { config, isLocale } from "@workspace/i18n/config";

import { EmailTemplate } from "../types";
import { ChangeEmail } from "./auth/change-email";
import { ConfirmEmail } from "./auth/confirm-email";
import { DeleteAccount } from "./auth/delete-account";
import { ExistingAccount } from "./auth/existing-account";
import { MagicLink } from "./auth/magic-link";
import { OrganizationInvitation } from "./auth/organization-invitation";
import { ResetPassword } from "./auth/reset-password";
import { SignInOtp } from "./auth/sign-in-otp";
import { ContactForm } from "./contact-form";
import {
  Activation,
  TrialEnded,
  TrialEnding,
  Welcome,
  WinBack,
} from "./lifecycle";
import { WaitlistLaunch } from "./waitlist-launch";

import type { CommonEmailProps, EmailVariables } from "../types";

interface EmailTemplateComponent<T extends EmailTemplate> {
  (
    props: EmailVariables[T] & CommonEmailProps,
  ): Promise<React.ReactElement> | React.ReactElement;
  subject:
    | ((
        props: EmailVariables[T] & CommonEmailProps,
      ) => Promise<string> | string)
    | string;
}

export const templates: {
  [K in EmailTemplate]: EmailTemplateComponent<K>;
} = {
  [EmailTemplate.RESET_PASSWORD]: ResetPassword,
  [EmailTemplate.MAGIC_LINK]: MagicLink,
  [EmailTemplate.SIGN_IN_OTP]: SignInOtp,
  [EmailTemplate.CONFIRM_EMAIL]: ConfirmEmail,
  [EmailTemplate.EXISTING_ACCOUNT]: ExistingAccount,
  [EmailTemplate.DELETE_ACCOUNT]: DeleteAccount,
  [EmailTemplate.CHANGE_EMAIL]: ChangeEmail,
  [EmailTemplate.ORGANIZATION_INVITATION]: OrganizationInvitation,
  [EmailTemplate.CONTACT_FORM]: ContactForm,
  [EmailTemplate.WELCOME]: Welcome,
  [EmailTemplate.ACTIVATION]: Activation,
  [EmailTemplate.TRIAL_ENDING]: TrialEnding,
  [EmailTemplate.TRIAL_ENDED]: TrialEnded,
  [EmailTemplate.WIN_BACK]: WinBack,
  [EmailTemplate.WAITLIST_LAUNCH]: WaitlistLaunch,
} as const;

export const getTemplate = async <T extends EmailTemplate>({
  id,
  locale: requested,
  variables,
}: {
  id: T;
  variables: EmailVariables[T];
  locale?: string;
}) => {
  // A retired language ("es") is written, and marked, as the default one.
  const locale =
    !requested || isLocale(requested) ? requested : config.defaultLocale;
  const template = templates[id];
  const subject =
    typeof template.subject === "function"
      ? await template.subject({ ...variables, locale })
      : template.subject;
  const email = await template({ ...variables, locale });

  const html = await render(email);
  const text = await render(email, { plainText: true });

  return { html, text, subject };
};
