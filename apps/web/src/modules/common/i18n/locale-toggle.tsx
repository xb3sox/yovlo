"use client";

import { usePathname, useRouter } from "next/navigation";

import {
  config,
  getPathname,
  LocaleLabel,
  useTranslation,
} from "@workspace/i18n";
import { cn } from "@workspace/ui";

import { appConfig } from "~/config/app";

import { setLocaleCookie } from "./actions";

import type { Locale } from "@workspace/i18n";

/**
 * Both languages in view, each in its own name: one tap, no menu. Always left
 * to right, so the switch does not jump from under the pointer. Plain buttons
 * keep marketing pages' first-load JS small (#290).
 */
export const LocaleToggle = ({ disabled }: { disabled?: boolean }) => {
  const { i18n, t } = useTranslation("common");
  const router = useRouter();
  const path = usePathname();

  const handleChange = async (locale: Locale) => {
    if (locale === i18n.language) return;
    await setLocaleCookie(locale);
    router.push(getPathname({ locale, path, defaultLocale: appConfig.locale }));
    router.refresh();
    await i18n.changeLanguage(locale);
  };

  return (
    <div
      role="group"
      dir="ltr"
      aria-label={t("language.label")}
      className="bg-muted inline-flex gap-1 rounded-full p-1"
    >
      {config.locales.map((locale) => (
        <button
          key={locale}
          type="button"
          lang={locale}
          disabled={disabled}
          aria-pressed={locale === i18n.language}
          onClick={() => void handleChange(locale)}
          className={cn(
            "focus-visible:ring-ring h-11 cursor-pointer rounded-full px-4 text-sm outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-60",
            locale === i18n.language
              ? "bg-background text-foreground font-semibold shadow-xs"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {LocaleLabel[locale]}
        </button>
      ))}
    </div>
  );
};
