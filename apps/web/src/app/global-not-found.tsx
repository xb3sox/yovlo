import "~/assets/styles/globals.css";
import { headers } from "next/headers";

import { appConfig } from "~/config/app";
import { getTranslation } from "~/lib/i18n";
import { Providers } from "~/lib/providers/providers";
import { PATHNAME_HEADER, localeFromPathname } from "~/lib/resolve-locale";
import { BaseLayout } from "~/modules/common/layout/base";
import { NotFound } from "~/modules/common/not-found";

import type { Metadata } from "next";

// Root params are unavailable when no route matched.
const getRequestLocale = async () =>
  localeFromPathname((await headers()).get(PATHNAME_HEADER), appConfig.locale);

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTranslation({
    ns: "common",
    locale: await getRequestLocale(),
  });

  return {
    title: t("notFoundPage.title"),
    robots: { index: false, follow: false },
  };
}

export default async function GlobalNotFound() {
  const locale = await getRequestLocale();

  return (
    <BaseLayout locale={locale}>
      <Providers locale={locale}>
        <NotFound locale={locale} />
      </Providers>
    </BaseLayout>
  );
}
