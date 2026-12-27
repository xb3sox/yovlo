import { useState } from "react";

import { FREE_CLOUD_DRAFTS } from "@workspace/billing";
import { cn } from "@workspace/ui";
import { ThemeMode } from "@workspace/ui";
import { Button, buttonVariants } from "@workspace/ui-web/button";
import { Icons } from "@workspace/ui-web/icons";
import { toast } from "@workspace/ui-web/toast";

import { appConfig } from "~/config/app";
import { StorageKey, useStorage } from "~/lib/storage";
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
import {
  Card,
  ConfirmInline,
  HIT,
  ROWS,
  ScreenHeader,
  Section,
  Segmented,
  SettingRow,
  SwitchRow,
  Tile,
  useNav,
} from "~/modules/yovlo/components/panel/kit";
import {
  AskPicker,
  Boundaries,
  GoalPicker,
  StyleNotes,
  StylePicker,
} from "~/modules/yovlo/components/panel/prefs";
import { openTinderProfile } from "~/modules/yovlo/components/panel/shared";
import { YourData } from "~/modules/yovlo/components/panel/your-data";
import { useAccount } from "~/modules/yovlo/lib/account";
import { downloadExport } from "~/modules/yovlo/lib/export";
import { useYovloFlags } from "~/modules/yovlo/lib/flags";
import { helpUrl } from "~/modules/yovlo/lib/help";
import {
  useProfile,
  useSetLocale,
  useSettings,
  useT,
} from "~/modules/yovlo/lib/hooks";
import {
  isAllOff,
  modeOf,
  sendsReplies,
  storage,
  withDrafts,
} from "~/modules/yovlo/lib/storage";
import {
  deleteAllData,
  setCloudSync,
  useCloudCopy,
} from "~/modules/yovlo/lib/sync";
import {
  reportRestriction,
  trackModeChange,
} from "~/modules/yovlo/lib/telemetry";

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
  drafts: "settings.drafts",
  ai: "settings.ai.title",
  data: "settings.privacy",
  look: "settings.look",
  help: "settings.helpTitle",
  advanced: "settings.advanced",
  ownAi: "settings.ownAi",
} as const satisfies Record<SettingsPage, string>;

const LANGUAGES = [
  ["en", "English"],
  ["ar", "العربية"],
  ["es", "Español"],
] as const;

const Hub = () => {
  const { t, locale } = useT();
  const { tone } = useSettings();
  const { user, cloudAi, freeDrafts, isPending } = useAccount();
  const aiName = useAiName();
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
            page="drafts"
            icon={<Icons.Pencil />}
            value={t(`style.${tone}`)}
          />
          <PageRow page="ai" icon={<Icons.Sparkles />} value={aiName} />
        </ul>
      </Section>
      <Section title={t("settings.app")}>
        <ul className={ROWS}>
          <PageRow
            page="data"
            icon={<Icons.ShieldCheck />}
            value={t("settings.privacyHint")}
          />
          <PageRow
            page="look"
            icon={<Icons.Globe2 />}
            value={LANGUAGES.find(([l]) => l === locale)?.[1]}
          />
          <PageRow page="help" icon={<Icons.LifeBuoy />} />
          <PageRow
            page="advanced"
            icon={<Icons.Settings />}
            value={t("settings.advancedHint")}
          />
        </ul>
      </Section>
    </div>
  );
};

/** A row that opens a page, with what is set now at its end. */
const PageRow = ({
  page,
  icon,
  value,
}: {
  page: SettingsPage;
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
        onClick={() => nav.open({ screen: "settings", page })}
        className="hover:bg-muted flex min-h-14 w-full items-center gap-3 rounded-[1.25rem] px-3 py-2 text-start transition-colors"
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

const AccountPage = () => <AccountCard />;

/** Everything that shapes a draft. */
const DraftsPage = () => {
  const { t } = useT();
  const { usePhotos } = useSettings();
  const profile = useProfile();
  const { photos } = useYovloFlags();
  return (
    <div className="flex flex-col gap-6">
      <Section title={t("goal.title")}>
        <GoalPicker />
      </Section>
      <Section title={t("style.title")}>
        <StylePicker />
        <StyleNotes />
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
      </Section>
      <Section title={t("prefs.boundaries")}>
        <Boundaries />
      </Section>
      <Section title={t("ask.title")} description={t("ask.sub")}>
        <AskPicker />
      </Section>
      <Section title={t("settings.profile")}>
        <Card>
          <SettingRow
            label={profile?.name ?? t("settings.noProfile")}
            desc={profile?.lookingFor}
          >
            <Button
              size="sm"
              variant="outline"
              className={HIT}
              onClick={openTinderProfile}
            >
              {t(profile ? "settings.reimport" : "settings.import")}
            </Button>
          </SettingRow>
        </Card>
      </Section>
    </div>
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
        <CloudConsent />
        {user || isPending ? null : (
          <a
            href={SIGN_IN_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(buttonVariants(), "h-11")}
          >
            {t("account.signIn")}
          </a>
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
  const { place: cloud, isOn: isSyncing } = useCloudCopy();
  const [wipe, setWipe] = useState(false);

  /** The panel goes back to first run after this: a failure is a toast. */
  const deleteAll = async () => {
    const left = await deleteAllData(user?.id ?? null).catch(() => null);
    // The next first run ends on Chats, not back here.
    if (left !== null) nav.go("chats");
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
      <Card>
        <SwitchRow
          id="cloud-sync"
          label={t("settings.sync")}
          desc={user ? t("settings.syncDesc") : t("settings.syncSignIn")}
          disabled={!user}
          checked={isSyncing}
          onCheckedChange={(on) => {
            if (user) void setCloudSync(user.id, on);
          }}
        />
      </Card>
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

const LookPage = () => {
  const { t, locale } = useT();
  const setLocale = useSetLocale();
  const { data: theme, set: setTheme } = useStorage(StorageKey.THEME);
  return (
    <div className="flex flex-col gap-6">
      <Section title={t("settings.language")}>
        <Segmented
          label={t("settings.language")}
          value={locale}
          onChange={(l) => void setLocale(l)}
          options={LANGUAGES.map(([l, name]) => [l, name])}
        />
      </Section>
      <Section title={t("theme.title")}>
        <Segmented
          label={t("theme.title")}
          value={theme.mode}
          onChange={(mode) => setTheme({ ...theme, mode })}
          options={[
            [ThemeMode.SYSTEM, t("theme.system")],
            [ThemeMode.LIGHT, t("theme.light")],
            [ThemeMode.DARK, t("theme.dark")],
          ]}
        />
      </Section>
    </div>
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
      </Card>
      <ReportRestriction />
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
    <Card className="flex flex-col gap-3">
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
    </Card>
  );
};

/** Who asks for a draft, and which AI writes it. */
const AdvancedPage = () => {
  const { t } = useT();
  const settings = useSettings();
  const { actions } = settings;
  return (
    <>
      <Card>
        <SwitchRow
          id="write-drafts"
          label={t("autopilot.drafts")}
          desc={t(
            sendsReplies(settings)
              ? "autopilot.draftsDescAuto"
              : "autopilot.draftsDesc",
          )}
          checked={!isAllOff(actions)}
          onCheckedChange={(on) => {
            const next = withDrafts(actions, on);
            trackModeChange(modeOf(actions), modeOf(next));
            void storage.setSettings({ actions: next });
          }}
        />
      </Card>
      <ul className={ROWS}>
        <PageRow page="ownAi" icon={<Icons.Key />} />
      </ul>
    </>
  );
};

const OwnAiPage = () => (
  <Card>
    <AiSetup />
  </Card>
);

const PAGES = {
  account: AccountPage,
  drafts: DraftsPage,
  ai: AiPage,
  data: DataPage,
  look: LookPage,
  help: HelpPage,
  advanced: AdvancedPage,
  ownAi: OwnAiPage,
} satisfies Record<SettingsPage, () => ReactNode>;
