import { useState } from "react";

import { FREE_CLOUD_DRAFTS } from "@workspace/billing";
import { cn } from "@workspace/ui";
import { ThemeMode } from "@workspace/ui";
import { Button, buttonVariants } from "@workspace/ui-web/button";
import { Icons } from "@workspace/ui-web/icons";
import { toast } from "@workspace/ui-web/toast";

import { appConfig } from "~/config/app";
import { StorageKey, useStorage } from "~/lib/storage";
import { Languages } from "~/modules/yovlo/components/panel/accents";
import {
  AccountCard,
  SIGN_IN_URL,
  UpgradePrompt,
} from "~/modules/yovlo/components/panel/account";
import { AiSetup, useAiName } from "~/modules/yovlo/components/panel/ai-setup";
import {
  CloudConsent,
  UsageConsent,
} from "~/modules/yovlo/components/panel/consent";
import { useAutopilotLine } from "~/modules/yovlo/components/panel/dock";
import {
  Card,
  ConfirmInline,
  ROWS,
  ScreenHeader,
  Section,
  Segmented,
  SwitchRow,
  Tile,
  useNav,
} from "~/modules/yovlo/components/panel/kit";
import { LanguageToggle } from "~/modules/yovlo/components/panel/language";
import {
  AskPicker,
  Boundaries,
  GoalPicker,
  LearnedStyle,
  StyleNotes,
  StylePicker,
} from "~/modules/yovlo/components/panel/prefs";
import { openTinderProfile } from "~/modules/yovlo/components/panel/shared";
import { YourData } from "~/modules/yovlo/components/panel/your-data";
import { useAccount } from "~/modules/yovlo/lib/account";
import { dealBreakerLabel } from "~/modules/yovlo/lib/deal-breakers";
import { downloadExport } from "~/modules/yovlo/lib/export";
import { useYovloFlags } from "~/modules/yovlo/lib/flags";
import { helpUrl } from "~/modules/yovlo/lib/help";
import {
  useAutomation,
  useProfile,
  useSettings,
  useT,
} from "~/modules/yovlo/lib/hooks";
import { storage } from "~/modules/yovlo/lib/storage";
import {
  deleteAllData,
  setCloudSync,
  useCloudCopy,
} from "~/modules/yovlo/lib/sync";
import { reportRestriction } from "~/modules/yovlo/lib/telemetry";

import type { ReactNode } from "react";
import type { SettingsPage } from "~/modules/yovlo/components/panel/kit";

/** One short list; each row opens a page of its own. */
export const SettingsScreen = ({ page }: { page?: SettingsPage }) => {
  const { t } = useT();
  if (!page) return <Hub />;
  const Page = PAGES[page];
  return (
    <div className="flex flex-col gap-4">
      <ScreenHeader title={t(TITLES[page])} />
      <Page />
    </div>
  );
};

const TITLES = {
  account: "account.title",
  profile: "settings.profile",
  goal: "goal.title",
  style: "style.title",
  dealBreakers: "prefs.boundaries",
  ask: "ask.title",
  ai: "settings.ai.title",
  data: "settings.privacy",
  help: "settings.helpTitle",
  ownAi: "settings.ownAi",
  autopilot: "mode.autopilot",
} as const satisfies Record<SettingsPage | "autopilot", string>;

const Hub = () => {
  const { t } = useT();
  const { data: theme, set: setTheme } = useStorage(StorageKey.THEME);
  const { user, cloudAi, freeDrafts, isPending } = useAccount();
  const aiName = useAiName();
  const { askWay, boundaries, intent, tone } = useSettings();
  const profile = useProfile();
  const { paused } = useAutomation();
  const { isOn } = useAutopilotLine();
  return (
    <div className="flex flex-col gap-5">
      <ScreenHeader title={t("settings.title")} />
      {freeDrafts === null ? null : <DraftsLeft left={freeDrafts} />}
      <Section title={t("settings.you")}>
        <ul className={ROWS}>
          <PageRow
            page="account"
            icon={<Icons.UserRound />}
            value={
              isPending
                ? null
                : t(
                    user
                      ? cloudAi
                        ? "account.pro"
                        : "account.free"
                      : "account.signIn",
                  )
            }
          />
          <PageRow
            page="goal"
            icon={<Icons.Heart />}
            value={t(`intent.${intent}`)}
          />
          <PageRow
            page="dealBreakers"
            icon={<Icons.Ban />}
            value={
              boundaries.length
                ? boundaries.map((b) => dealBreakerLabel(b, t)).join(", ")
                : t("settings.data.none")
            }
          />
          <PageRow
            page="profile"
            icon={<Icons.Flame />}
            value={profile?.name ?? t("settings.noProfile")}
          />
        </ul>
      </Section>
      <Section title={t("settings.does")}>
        <ul className={ROWS}>
          <PageRow
            page="autopilot"
            icon={<Icons.Zap />}
            value={t(
              paused
                ? "status.paused"
                : isOn
                  ? "settings.isOn"
                  : "settings.isOff",
            )}
          />
          <PageRow
            page="style"
            icon={<Icons.MessageCircle />}
            value={t(`style.${tone}`)}
          />
          <PageRow
            page="ask"
            icon={<Icons.CalendarHeart />}
            value={t(`ask.${askWay}`)}
          />
          <PageRow page="ai" icon={<Icons.Sparkles />} value={aiName} />
        </ul>
      </Section>
      <Section title={t("settings.app")}>
        <ul className={ROWS}>
          <ControlRow icon={<Icons.Globe2 />} label={t("settings.language")}>
            <LanguageToggle />
          </ControlRow>
          <ControlRow icon={<Icons.SunMoon />} label={t("theme.title")}>
            <Segmented
              label={t("theme.title")}
              value={theme.mode}
              onChange={(mode) => setTheme({ ...theme, mode })}
              options={THEMES.map(([mode, Icon, name]) => [
                mode,
                <>
                  <Icon aria-hidden />
                  <span className="sr-only">{t(name)}</span>
                </>,
              ])}
            />
          </ControlRow>
          <PageRow page="data" icon={<Icons.ShieldCheck />} />
          <PageRow page="help" icon={<Icons.LifeBuoy />} />
        </ul>
      </Section>
    </div>
  );
};

const THEMES = [
  [ThemeMode.SYSTEM, Icons.Laptop, "theme.system"],
  [ThemeMode.LIGHT, Icons.Sun, "theme.light"],
  [ThemeMode.DARK, Icons.Moon, "theme.dark"],
] as const;

/** A setting changed right in the list. */
const ControlRow = ({
  icon,
  label,
  children,
}: {
  icon: ReactNode;
  label: string;
  children: ReactNode;
}) => (
  <li className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-1.5">
    <Tile>{icon}</Tile>
    <span className="flex-1 text-sm font-semibold">{label}</span>
    {children}
  </li>
);

/** A row that opens a page, with what is set now at its end. */
const PageRow = ({
  page,
  icon,
  value,
}: {
  /** Autopilot has its own screen: the bar on Chats opens it too. */
  page: SettingsPage | "autopilot";
  icon: ReactNode;
  value?: ReactNode;
}) => {
  const { t } = useT();
  const nav = useNav();
  return (
    <li>
      <button
        type="button"
        data-page={page}
        onClick={() =>
          nav.open(
            page === "autopilot"
              ? { screen: "autopilot" }
              : { screen: "settings", page },
          )
        }
        className="hover:bg-muted flex min-h-14 w-full items-center gap-3 px-4 py-2 text-start transition-colors"
      >
        <Tile>{icon}</Tile>
        <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3">
          <span className="text-sm font-semibold">{t(TITLES[page])}</span>
          {value ? (
            <span className="text-muted-foreground text-xs">{value}</span>
          ) : null}
        </span>
        <Icons.ChevronRight
          aria-hidden
          className="text-muted-foreground size-4 shrink-0 rtl:rotate-180"
        />
      </button>
    </li>
  );
};

/** The free drafts as a bar; the words say the same. */
const DraftsLeft = ({ left }: { left: number }) => {
  const { t } = useT();
  return (
    <Card className="flex flex-col gap-2.5 p-4">
      <p className="text-sm font-semibold">
        {t("settings.freeOf", { left, total: FREE_CLOUD_DRAFTS })}
      </p>
      <span aria-hidden className="bg-muted h-2 overflow-hidden rounded-full">
        <span
          className="bg-primary block h-full rounded-full"
          style={{ width: `${(left / FREE_CLOUD_DRAFTS) * 100}%` }}
        />
      </span>
    </Card>
  );
};

const AccountPage = () => {
  const { t } = useT();
  const { user } = useAccount();
  const { isOn: isSyncing } = useCloudCopy();
  return (
    <>
      <AccountCard />
      {/* Sync needs an account: no dead switch without one. */}
      {user ? (
        <Card>
          <SwitchRow
            id="cloud-sync"
            label={t("settings.sync")}
            desc={t("settings.syncDesc")}
            checked={isSyncing}
            onCheckedChange={(on) => void setCloudSync(user.id, on)}
          />
        </Card>
      ) : null}
    </>
  );
};

const ProfilePage = () => {
  const { t } = useT();
  const profile = useProfile();
  return (
    <Card className="flex flex-col gap-3">
      <p className="flex flex-col text-sm font-medium">
        {profile?.name ?? t("settings.noProfile")}
        <span className="text-muted-foreground text-xs font-normal">
          {t("settings.profileDesc")}
        </span>
      </p>
      <Button
        variant={profile ? "outline" : "default"}
        className="h-11 w-full"
        onClick={openTinderProfile}
      >
        {t(profile ? "settings.reimport" : "settings.import")}
      </Button>
    </Card>
  );
};

const StylePage = () => {
  const { t } = useT();
  const { usePhotos } = useSettings();
  const { photos } = useYovloFlags();
  return (
    <div className="flex flex-col gap-6">
      <Section title={t("style.flavor")}>
        <StylePicker />
      </Section>
      <Section
        title={t("style.languages")}
        description={t("style.languagesDesc")}
      >
        <Languages />
      </Section>
      <Section title={t("style.notes")}>
        <StyleNotes />
      </Section>
      <Section title={t("style.learned.title")}>
        <LearnedStyle />
      </Section>
      {photos ? (
        <Card>
          <SwitchRow
            id="use-photos"
            label={t("style.photos")}
            desc={t("style.photosDesc")}
            checked={usePhotos}
            onCheckedChange={(on) =>
              void storage.setSettings({ usePhotos: on })
            }
          />
        </Card>
      ) : null}
    </div>
  );
};

const AskPage = () => {
  const { t } = useT();
  return (
    <>
      <p className="text-muted-foreground px-1 text-sm">{t("ask.sub")}</p>
      <AskPicker />
    </>
  );
};

/** Two choices: this computer and YOVLO Cloud. The rest is one tap further. */
const AiPage = () => {
  const { t } = useT();
  const { user, isPending } = useAccount();
  return (
    <>
      <AiSetup isShort />
      <Card className="flex flex-col gap-3">
        {user || isPending ? (
          <CloudConsent />
        ) : (
          <>
            {/* No switch to flip before there is an account. */}
            <p className="flex flex-col text-sm font-medium">
              {t("settings.ai.cloud")}
              <span className="text-muted-foreground text-xs font-normal">
                {t("settings.useCloudSignIn")}
              </span>
            </p>
            <a
              href={SIGN_IN_URL}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(buttonVariants(), "h-11")}
            >
              {t("account.signIn")}
            </a>
          </>
        )}
        <UpgradePrompt />
      </Card>
      <ul className={ROWS}>
        <PageRow page="ownAi" icon={<Icons.Key />} />
      </ul>
    </>
  );
};

const DataPage = () => {
  const { t } = useT();
  const nav = useNav();
  const { user } = useAccount();
  const { place: cloud } = useCloudCopy();
  const [wipe, setWipe] = useState(false);

  /** The panel goes back to first run after this: a failure is a toast. */
  const deleteAll = async () => {
    const left = await deleteAllData(user?.id ?? null).catch(() => null);
    // The next first run ends on Chats, not back here.
    if (left !== null) nav.home();
    if (left === "done") return;
    toast.add({
      type: "error",
      ...(left === null
        ? { title: t("settings.wipeFailed") }
        : {
            title: t("settings.wipeCloudFailed"),
            description: t(
              left === "waiting"
                ? "settings.wipeCloudRetry"
                : "settings.data.copyKept",
            ),
            timeout: 15_000,
          }),
    });
  };

  return (
    <>
      <p className="text-muted-foreground px-1 text-sm">
        {cloud === "device"
          ? t("settings.privacyDesc")
          : cloud === "synced"
            ? t("settings.privacySynced")
            : t(`settings.data.${cloud}`)}
      </p>
      <UsageConsent />
      <YourData cloud={cloud} />
      <Card className="flex flex-col gap-3">
        <Button
          variant="outline"
          className="h-11 w-full"
          aria-describedby="export-desc"
          onClick={() => void downloadExport()}
        >
          <Icons.Download /> {t("settings.export")}
        </Button>
        <p id="export-desc" className="text-muted-foreground text-xs">
          {t("settings.exportDesc")}
        </p>
        {wipe ? (
          <ConfirmInline
            text={t(user ? "settings.wipeWarnCloud" : "settings.wipeWarnLocal")}
            confirm={t("settings.wipe")}
            onCancel={() => setWipe(false)}
            onConfirm={() => void deleteAll()}
          />
        ) : (
          <Button
            variant="outline"
            className="text-destructive dark:bg-background dark:hover:bg-muted h-11 w-full"
            onClick={() => setWipe(true)}
          >
            <Icons.Trash2 /> {t("settings.wipe")}
          </Button>
        )}
      </Card>
    </>
  );
};

const HelpPage = () => {
  const { t, locale } = useT();
  return (
    <>
      <Card className="flex flex-col gap-3">
        <p className="text-muted-foreground text-sm">
          {t("settings.helpDesc")}
        </p>
        <a
          href={helpUrl(appConfig.url, { version: appConfig.version, locale })}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(buttonVariants(), "h-11")}
        >
          {t("settings.help")}
        </a>
        <ReportRestriction />
      </Card>
      <p className="text-muted-foreground px-1 text-xs">
        {t("settings.notAffiliated")}
      </p>
    </>
  );
};

/** Tinder limited or warned the account: one tap records it (no details). */
const ReportRestriction = () => {
  const { t } = useT();
  const [done, setDone] = useState<"sent" | "off" | null>(null);
  const [busy, setBusy] = useState(false);

  const report = async () => {
    setBusy(true); // one report per tap, even on a double click
    // Usage stats off: nothing is sent, the panel says so, and a retry stays.
    setDone((await reportRestriction()) ? "sent" : "off");
    setBusy(false);
  };

  return (
    <>
      {done ? (
        <p role="status" className="text-sm">
          {t(
            done === "sent"
              ? "settings.restrictionDone"
              : "settings.restrictionOff",
          )}
        </p>
      ) : null}
      {done === "sent" ? null : (
        <Button
          variant="outline"
          className="h-11"
          disabled={busy}
          onClick={() => void report()}
        >
          <Icons.ShieldAlert /> {t("settings.restriction")}
        </Button>
      )}
    </>
  );
};

const OwnAiPage = () => <AiSetup />;

const PAGES = {
  account: AccountPage,
  profile: ProfilePage,
  goal: GoalPicker,
  style: StylePage,
  dealBreakers: Boundaries,
  ask: AskPage,
  ai: AiPage,
  data: DataPage,
  help: HelpPage,
  ownAi: OwnAiPage,
} satisfies Record<SettingsPage, () => ReactNode>;
