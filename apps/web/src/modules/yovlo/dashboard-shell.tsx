"use client";

import { useParams, usePathname } from "next/navigation";

import { useTranslation } from "@workspace/i18n";
import { cn } from "@workspace/ui";
import { Icons } from "@workspace/ui-web/icons";
import {
  SidebarInset,
  SidebarMenu,
  SidebarMenuItem,
} from "@workspace/ui-web/sidebar";

import { pathsConfig } from "~/config/paths";
import { authClient } from "~/lib/auth/client";
import { DashboardInset } from "~/modules/common/layout/dashboard/inset";
import { ThemeToggle } from "~/modules/common/theme";
import { TurboLink } from "~/modules/common/turbo-link";
import { AccountSwitcher } from "~/modules/organization/account-switcher";
import { UserNavigation } from "~/modules/user/user-navigation";

import { DraftGuard } from "./draft-guard";

import type { User } from "@workspace/auth";

const paths = pathsConfig.dashboard.user;

const usePage = () => {
  const pathname = usePathname();
  const params = useParams();
  const prefix = params.locale ? "/" + String(params.locale) : "";
  return prefix && pathname.startsWith(prefix + "/")
    ? pathname.slice(prefix.length)
    : pathname;
};

const navClass =
  "relative flex min-h-14 w-full flex-col items-center justify-center gap-1.5 rounded-xl px-1 py-2 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring md:min-h-16";
// The page you are on: a bar and bold text (docs/BRAND.md, "Components").
const activeClass =
  "text-foreground font-bold before:bg-primary before:absolute before:inset-x-6 before:top-0 before:h-[3px] before:rounded-full md:before:inset-x-auto md:before:inset-y-4 md:before:start-0 md:before:h-auto md:before:w-[3px]";

const isOn = (path: string, href: string) =>
  path === href || path.startsWith(`${href}/`);

function PersonalNav({ mobile = false }: { mobile?: boolean }) {
  const { t } = useTranslation(["common", "dashboard"]);
  const path = usePage();
  const onBilling = isOn(path, paths.settings.billing);
  const items = [
    {
      href: paths.index,
      label: t("dashboard:user.yovlo.overview"),
      Icon: Icons.Home,
      isCurrent: path === paths.index,
    },
    {
      href: paths.settings.billing,
      label: t("billing"),
      Icon: Icons.CreditCard,
      isCurrent: onBilling,
    },
    {
      href: paths.settings.index,
      label: t("settings"),
      Icon: Icons.Settings,
      isCurrent: isOn(path, paths.settings.index) && !onBilling,
    },
  ];
  return (
    <nav
      aria-label={t("dashboard")}
      data-slot={mobile ? "personal-mobile-nav" : "sidebar-content"}
      className={mobile ? "grid grid-cols-3 gap-1" : "grid gap-1.5"}
    >
      {items.map(({ href, label, Icon, isCurrent }) => (
        <TurboLink
          key={href}
          href={href}
          aria-current={isCurrent ? "page" : undefined}
          className={cn(navClass, isCurrent && activeClass)}
        >
          <Icon className="size-5" aria-hidden />
          <span>{label}</span>
        </TurboLink>
      ))}
    </nav>
  );
}

export function PersonalDashboardShell({
  user,
  children,
}: {
  user: User;
  children: React.ReactNode;
}) {
  const { data: organizations } = authClient.useListOrganizations();

  return (
    <DraftGuard>
      <aside
        data-slot="personal-sidebar"
        className="bg-sidebar text-sidebar-foreground fixed start-0 top-(--banner-height,0px) bottom-(--consent-banner-height,0px) z-20 hidden w-[94px] flex-col gap-6 border-e px-2.5 pt-5 pb-4 md:flex"
      >
        <TurboLink
          href={paths.index}
          aria-label="YOVLO"
          className="flex h-12 items-center justify-center"
        >
          <Icons.Logo className="size-8" aria-hidden />
        </TurboLink>
        <PersonalNav />
        <div className="mt-auto grid gap-2 border-t pt-3">
          {!!organizations?.length && (
            <div className="[&_[data-slot=sidebar-menu-button]]:justify-center [&_[data-slot=sidebar-menu-button]>div]:hidden [&_[data-slot=sidebar-menu-button]>svg]:hidden">
              <AccountSwitcher user={user} />
            </div>
          )}
          <SidebarMenu>
            <SidebarMenuItem>
              <UserNavigation user={user} compact />
            </SidebarMenuItem>
          </SidebarMenu>
        </div>
      </aside>
      <SidebarInset className="w-full min-w-0 pb-[calc(68px+env(safe-area-inset-bottom))] md:ms-[94px] md:pb-0">
        <header className="flex h-14 shrink-0 items-center gap-2 px-4 md:justify-end md:px-7">
          <TurboLink
            href={paths.index}
            aria-label="YOVLO"
            className="me-auto md:hidden"
          >
            <Icons.LogoText className="h-7 w-[74px]" aria-hidden />
          </TurboLink>
          <div className="md:hidden">
            <SidebarMenu>
              <SidebarMenuItem>
                <UserNavigation user={user} compact />
              </SidebarMenuItem>
            </SidebarMenu>
          </div>
          {!!organizations?.length && (
            <div className="max-w-36 md:hidden">
              <AccountSwitcher user={user} />
            </div>
          )}
          <ThemeToggle />
        </header>
        <DashboardInset className="max-w-[1180px] items-stretch gap-4 px-4 pt-1 pb-6 sm:px-6 lg:px-8 lg:pt-2">
          {children}
        </DashboardInset>
      </SidebarInset>
      <div className="bg-sidebar fixed inset-x-0 bottom-(--consent-banner-height,0px) z-30 border-t px-2 pt-1 pb-[max(4px,env(safe-area-inset-bottom))] md:hidden">
        <PersonalNav mobile />
      </div>
    </DraftGuard>
  );
}
