import { useEffect, useRef, useState } from "react";

import { cn } from "@workspace/ui";
import { Button, buttonVariants } from "@workspace/ui-web/button";
import { Checkbox } from "@workspace/ui-web/checkbox";
import { Icons } from "@workspace/ui-web/icons";
import { Progress } from "@workspace/ui-web/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui-web/select";

import { authClient } from "~/lib/auth";
import {
  CloudCopyNote,
  SIGN_IN_URL,
} from "~/modules/yovlo/components/panel/account";
import {
  UsageConsent,
  setCloudDrafts,
} from "~/modules/yovlo/components/panel/consent";
import { Disclosure } from "~/modules/yovlo/components/panel/disclosure";
import { Avatar, Card } from "~/modules/yovlo/components/panel/kit";
import { openAfterFirstRun } from "~/modules/yovlo/components/panel/shared";
import { useAccount } from "~/modules/yovlo/lib/account";
import { needsDisclosure } from "~/modules/yovlo/lib/disclosure";
import { useSetLocale, useSettings, useT } from "~/modules/yovlo/lib/hooks";
import { builtinStatus, downloadBuiltin } from "~/modules/yovlo/lib/llm";
import { storage } from "~/modules/yovlo/lib/storage";
import { YovloEvent, trackEvent } from "~/modules/yovlo/lib/telemetry";

import { version } from "../../../../../package.json";

import type { ReactNode } from "react";
import type { BuiltinStatus } from "~/modules/yovlo/lib/llm";
import type { AI_PICKS, ONBOARDING_STEPS } from "~/modules/yovlo/lib/telemetry";

type Step = (typeof ONBOARDING_STEPS)[number];
type Pick = (typeof AI_PICKS)[number];

const LANGUAGES = [
  { value: "en", label: "English" },
  { value: "es", label: "Español" },
  { value: "ar", label: "العربية" },
] as const;

const WIDE = "h-auto min-h-13 w-full whitespace-normal";

const finish = async (ai: Pick) => {
  // The one picked is asked first; the others stay behind it.
  if (ai !== "skip") {
    const { aiOrder } = await storage.getSettings();
    await storage.setSettings({
      aiOrder: [ai, ...aiOrder.filter((p) => p !== ai)],
    });
  }
  await storage.setSettings({ onboarded: true });
  trackEvent(YovloEvent.AI_PICKED, { ai, version });
  trackEvent(YovloEvent.ONBOARDED);
  await openAfterFirstRun();
};

/**
 * First run: what YOVLO does and the risk, what it reads, who writes. Goal,
 * style and mode start on their defaults and live in Settings.
 */
export const FirstRun = () => {
  const settings = useSettings();
  const [moved, setStep] = useState<Step | null>(null);
  // Closed halfway: go on where the last yes was given. Not a first state:
  // the saved settings arrive a moment after the first paint.
  const step =
    moved ??
    (!settings.adult
      ? "welcome"
      : needsDisclosure(settings)
        ? "disclosure"
        : "ai");

  // The button just pressed is gone: the keyboard and screen reader go on at
  // the new step. Not on the first paint, which nobody asked for.
  const screen = useRef<HTMLElement>(null);
  useEffect(() => {
    if (moved) screen.current?.focus({ preventScroll: true });
  }, [moved]);

  // Funnel: each step shown (fixed labels only; sent with usage stats on).
  useEffect(() => {
    window.scrollTo(0, 0);
    // This screen also paints for a moment before saved settings arrive.
    let isShown = true;
    const report = async () => {
      const { onboarded } = await storage.getSettings();
      if (isShown && !onboarded)
        trackEvent(YovloEvent.ONBOARDING_STEP, { step, version });
    };
    void report();
    return () => {
      isShown = false;
    };
  }, [step]);

  return (
    <main
      key={step}
      ref={screen}
      tabIndex={-1}
      className="yovlo-screen relative flex min-h-screen min-w-0 flex-col gap-5 overflow-x-clip px-5 pt-5 pb-5 outline-none"
    >
      {step === "welcome" ? (
        <Welcome onNext={() => setStep("disclosure")} />
      ) : step === "disclosure" ? (
        <>
          <Back onClick={() => setStep("welcome")} />
          <Disclosure onAccept={() => setStep("ai")}>
            <UsageConsent />
            <Dots on={2} />
          </Disclosure>
        </>
      ) : step === "ai" ? (
        <WhoWrites
          onBack={() => setStep("disclosure")}
          onCloud={() => setStep("cloud")}
          onPick={(ai) => void finish(ai)}
        />
      ) : (
        <TurnOnCloud
          onBack={() => setStep("ai")}
          onDone={() => void finish("cloud")}
        />
      )}
    </main>
  );
};

const Hero = ({ children }: { children: ReactNode }) => (
  <h1 className="text-center text-4xl leading-[1.1] font-extrabold tracking-tight text-balance rtl:leading-tight rtl:tracking-normal">
    {children}
  </h1>
);

const Back = ({ onClick }: { onClick: () => void }) => {
  const { t } = useT();
  return (
    <Button
      size="icon"
      variant="secondary"
      className="bg-card shadow-soft size-11 shrink-0 rounded-full"
      aria-label={t("common.back")}
      onClick={onClick}
    >
      <Icons.ChevronLeft className="size-5 rtl:rotate-180" />
    </Button>
  );
};

const Dots = ({ on }: { on: 1 | 2 | 3 }) => {
  const { t } = useT();
  return (
    <div
      role="img"
      aria-label={t("onb.step", { n: on, total: 3 })}
      className="flex justify-center gap-1.5"
    >
      {[1, 2, 3].map((i) => (
        <span
          key={i}
          className={cn(
            "h-1.5 rounded-full",
            i === on ? "bg-primary w-7" : "bg-input w-4",
          )}
        />
      ))}
    </div>
  );
};

/** Soft color behind the cards. Setup only (docs/BRAND.md). */
const Glow = ({ className }: { className?: string }) => (
  <div
    aria-hidden
    className={cn("yovlo-glow pointer-events-none absolute -z-0", className)}
  />
);

const Welcome = ({ onNext }: { onNext: () => void }) => {
  const { t, locale } = useT();
  const setLocale = useSetLocale();
  const { adult: saved } = useSettings();
  const [ticked, setTicked] = useState(false);
  // 18+ only: nobody passes without saying so.
  const isAdult = saved || ticked;

  return (
    <>
      <Glow className="inset-x-2 top-20 h-72" />
      <div className="relative flex justify-end">
        <Select
          value={locale}
          items={[...LANGUAGES]}
          onValueChange={(l) => l && void setLocale(l)}
        >
          <SelectTrigger
            aria-label={t("settings.language")}
            className="bg-card shadow-soft min-h-11 rounded-full border-transparent px-4 font-semibold"
          >
            <Icons.Globe2 aria-hidden className="size-4" />
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {LANGUAGES.map(({ value, label }) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <figure className="relative flex flex-col gap-3 py-2">
        <Card className="shadow-float flex max-w-[82%] items-center gap-3 self-start rounded-3xl p-3.5">
          <Avatar name={t("onb.example.name")} className="size-9 text-sm" />
          <span className="flex min-w-0 flex-col text-sm">
            <span className="text-muted-foreground text-xs">
              {t("onb.example.name")}
            </span>
            <span className="font-semibold">{t("onb.example.message")}</span>
          </span>
        </Card>
        <div className="bg-draft text-draft-foreground shadow-float flex max-w-[88%] flex-col gap-0.5 self-end rounded-3xl rounded-ee-lg px-4 py-3">
          <span className="flex items-center gap-1 text-xs font-semibold">
            <Icons.Pencil aria-hidden className="size-3" />
            {t("chat.draftUnsent")}
          </span>
          <span className="font-semibold">{t("onb.example.draft")}</span>
        </div>
        <Card className="shadow-float ms-3 flex max-w-[86%] items-center gap-3 self-start rounded-3xl p-3.5">
          <span className="bg-success text-success-foreground flex size-9 shrink-0 items-center justify-center rounded-full">
            <Icons.Check aria-hidden className="size-4" />
          </span>
          <span className="flex min-w-0 flex-col text-sm">
            <span className="font-semibold">{t("onb.example.sent")}</span>
            <span className="text-muted-foreground text-xs">
              {t("onb.example.sentDesc")}
            </span>
          </span>
        </Card>
        <figcaption className="text-muted-foreground text-center text-xs">
          {t("onb.example.label")}
        </figcaption>
      </figure>

      <div className="relative mt-auto flex flex-col gap-4">
        <Hero>{t("onb.welcome")}</Hero>
        <div className="flex items-start gap-3 text-sm">
          <Icons.TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          <p>
            <strong className="font-semibold">{t("onb.tinder")}</strong>
            <br />
            <span className="text-muted-foreground">{t("onb.tinderDesc")}</span>
          </p>
        </div>
        <label
          htmlFor="onb-adult"
          className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium"
        >
          <Checkbox
            id="onb-adult"
            className="shrink-0"
            checked={isAdult}
            onCheckedChange={(v) => setTicked(v)}
          />
          {t("onb.adult")}
        </label>
        {/* After Delete all data: a copy it couldn't delete yet. */}
        <CloudCopyNote />
        {/* Why the button is greyed out, next to it (not only a tooltip). */}
        {isAdult ? null : (
          <p
            id="onb-blocked"
            className="text-muted-foreground -my-1 text-center text-xs"
          >
            {t("onb.adultNeeded")}
          </p>
        )}
        <Dots on={1} />
        <Button
          size="lg"
          className={WIDE}
          disabled={!isAdult}
          aria-describedby={isAdult ? undefined : "onb-blocked"}
          onClick={() => {
            if (!saved) void storage.setSettings({ adult: true });
            onNext();
          }}
        >
          {t("onb.start")}
        </Button>
      </div>
    </>
  );
};

/** The browser's AI or YOVLO Cloud; nothing is picked beforehand. */
const WhoWrites = ({
  onBack,
  onCloud,
  onPick,
}: {
  onBack: () => void;
  onCloud: () => void;
  onPick: (ai: Pick) => void;
}) => {
  const { t, locale } = useT();
  const { user } = useAccount();
  const { refetch } = authClient.useSession();
  const [browser, setBrowser] = useState<BuiltinStatus | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);

  useEffect(() => {
    let isCurrent = true;
    void builtinStatus().then((s) => isCurrent && setBrowser(s));
    return () => {
      isCurrent = false;
    };
  }, []);

  // They sign in in another tab: look again when they come back.
  useEffect(() => {
    if (!isSigningIn) return;
    if (user) return onCloud();
    const look = () => void refetch();
    window.addEventListener("focus", look);
    return () => window.removeEventListener("focus", look);
  }, [isSigningIn, user, refetch, onCloud]);

  const computer =
    browser === null ? (
      <p role="status" className="text-muted-foreground text-center text-sm">
        {t("onb.ai.checking")}
      </p>
    ) : browser === "unavailable" ? null : (
      <ThisComputer status={browser} onReady={() => onPick("builtin")} />
    );
  const cloud = isSigningIn ? (
    <Card className="flex flex-col items-center gap-3 rounded-4xl p-6 text-center">
      <Icons.Cloud aria-hidden className="size-8" strokeWidth={1.6} />
      <p role="status" className="text-lg font-bold">
        {t("onb.ai.otherTab")}
      </p>
      <p className="text-muted-foreground text-sm">
        {t("onb.ai.otherTabDesc")}
      </p>
      <Button size="lg" className={WIDE} onClick={() => void refetch()}>
        {t("onb.ai.back")}
      </Button>
      <SignInLink>{t("onb.ai.reopen")}</SignInLink>
    </Card>
  ) : (
    <Choice
      icon={<Icons.Cloud />}
      title={t("settings.ai.cloud")}
      desc={t("onb.ai.cloudDesc")}
      href={user ? undefined : SIGN_IN_URL}
      onClick={user ? onCloud : () => setIsSigningIn(true)}
    />
  );
  // Small models write Arabic poorly, and a download is a wait.
  const isCloudFirst = locale === "ar" || browser !== "available";

  return (
    <>
      <Back onClick={onBack} />
      <Hero>{t("onb.ai.title")}</Hero>
      <div className="flex flex-col gap-4">
        {isCloudFirst ? cloud : computer}
        {isCloudFirst ? computer : cloud}
      </div>
      <div className="mt-auto flex flex-col gap-3">
        <Dots on={3} />
        <Button
          size="lg"
          variant="ghost"
          className={WIDE}
          onClick={() => onPick("skip")}
        >
          {t("onb.ai.skip")}
        </Button>
      </div>
    </>
  );
};

const CHOICE =
  "bg-card shadow-soft hover:bg-muted flex w-full flex-col items-center gap-1.5 rounded-4xl px-6 py-7 text-center transition-colors";

/** A big card to tap. */
const Choice = ({
  icon,
  title,
  desc,
  href,
  onClick,
}: {
  icon: ReactNode;
  title: string;
  desc: string;
  /** Opens in a new tab. */
  href?: string;
  onClick: () => void;
}) => {
  const body = (
    <>
      <span aria-hidden className="mb-1 [&>svg]:size-8 [&>svg]:stroke-[1.6]">
        {icon}
      </span>
      <span className="text-lg font-bold">{title}</span>
      <span className="text-muted-foreground text-sm text-balance">{desc}</span>
    </>
  );
  return href ? (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={CHOICE}
      onClick={onClick}
    >
      {body}
    </a>
  ) : (
    <button type="button" className={CHOICE} onClick={onClick}>
      {body}
    </button>
  );
};

const SignInLink = ({ children }: { children: ReactNode }) => (
  <a
    href={SIGN_IN_URL}
    target="_blank"
    rel="noopener noreferrer"
    className={cn(buttonVariants({ variant: "ghost" }), "min-h-11")}
  >
    {children}
  </a>
);

/** The browser's own AI: ready, or one download away. */
const ThisComputer = ({
  status,
  onReady,
}: {
  status: BuiltinStatus;
  onReady: () => void;
}) => {
  const { t, locale } = useT();
  const [part, setPart] = useState<number | null>(null);
  const [hasFailed, setHasFailed] = useState(false);

  const start = async () => {
    if (status === "available") return onReady();
    setHasFailed(false);
    setPart(0);
    try {
      await downloadBuiltin(setPart);
      if ((await builtinStatus()) === "available") return onReady();
      setHasFailed(true);
    } catch {
      setHasFailed(true);
    }
    setPart(null);
  };

  if (part !== null)
    return (
      <Card className="flex flex-col items-center gap-3 rounded-4xl p-6 text-center">
        <Icons.Laptop aria-hidden className="size-8" strokeWidth={1.6} />
        <p role="status" className="text-lg font-bold">
          {t("onb.ai.downloading")}
        </p>
        <Progress
          value={part * 100}
          locale={locale}
          aria-label={t("onb.ai.downloading")}
        />
        <p className="text-muted-foreground text-sm">
          {t("onb.ai.downloadingDesc")}
        </p>
      </Card>
    );
  return (
    <div className="flex flex-col gap-2">
      <Choice
        icon={<Icons.Laptop />}
        title={t("onb.ai.computer")}
        desc={t(
          status === "available" ? "onb.ai.computerDesc" : "onb.ai.computerGet",
        )}
        onClick={() => void start()}
      />
      {hasFailed ? (
        <p role="alert" className="text-destructive text-center text-sm">
          {t("onb.ai.downloadFailed")}
        </p>
      ) : null}
    </div>
  );
};

/** Its own yes, with the full list of what the AI gets. */
const TurnOnCloud = ({
  onBack,
  onDone,
}: {
  onBack: () => void;
  onDone: () => void;
}) => {
  const { t } = useT();
  const { user, cloudAi, freeDrafts, isPending, retry } = useAccount();
  const gets = [
    [Icons.MessageCircle, "onb.cloud.chats"],
    [Icons.Pencil, "onb.cloud.notes"],
    [Icons.AtSign, "onb.cloud.handles"],
  ] as const;
  const isOffered = !!user && (cloudAi || !!freeDrafts);

  return (
    <>
      <Glow className="inset-x-6 top-4 h-52" />
      <div className="relative flex flex-1 flex-col justify-center gap-4">
        <Icons.Cloud
          aria-hidden
          className="mx-auto size-14"
          strokeWidth={1.4}
        />
        <Hero>{t("onb.cloud.title")}</Hero>
        <p className="text-center">{t("onb.cloud.sub")}</p>
        <Card className="p-0">
          <ul className="divide-y">
            {gets.map(([Icon, key]) => (
              <li key={key} className="flex items-center gap-3 p-4 text-sm">
                <Icon aria-hidden className="size-5 shrink-0" />
                {t(key)}
              </li>
            ))}
          </ul>
        </Card>
        <p className="text-muted-foreground text-center text-sm text-balance">
          {t("onb.cloud.stored")}
        </p>
      </div>
      <div className="relative flex flex-col gap-2">
        {/* What stands in the way, when Turn on can't work. */}
        <p role="status" className="text-center text-sm empty:hidden">
          {isOffered
            ? null
            : isPending
              ? t("onb.ai.checking")
              : t(
                  freeDrafts === 0 ? "onb.cloud.used" : "onb.cloud.unavailable",
                )}
        </p>
        {isOffered || isPending || freeDrafts === 0 ? (
          <Button
            size="lg"
            className={WIDE}
            disabled={!isOffered}
            onClick={() =>
              void setCloudDrafts(user?.id ?? null, cloudAi).then(onDone)
            }
          >
            {t("onb.cloud.on")}
          </Button>
        ) : (
          <Button size="lg" className={WIDE} onClick={retry}>
            {t("common.tryAgain")}
          </Button>
        )}
        <Button size="lg" variant="ghost" className={WIDE} onClick={onBack}>
          {t("onb.cloud.later")}
        </Button>
      </div>
    </>
  );
};
