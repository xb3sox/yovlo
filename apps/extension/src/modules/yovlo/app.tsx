import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { cn } from "@workspace/ui";
import { Button } from "@workspace/ui-web/button";
import { Icons } from "@workspace/ui-web/icons";

import { Disclosure } from "~/modules/yovlo/components/panel/disclosure";
import { HIT, NavContext } from "~/modules/yovlo/components/panel/kit";
import { Notices } from "~/modules/yovlo/components/panel/notices";
import { SiteSwitcher } from "~/modules/yovlo/components/panel/sites";
import { ChatScreen } from "~/modules/yovlo/components/screens/chat";
import { Chats } from "~/modules/yovlo/components/screens/chats";
import { Dates } from "~/modules/yovlo/components/screens/dates";
import { FirstRun } from "~/modules/yovlo/components/screens/first-run";
import { PlanDate } from "~/modules/yovlo/components/screens/plan-date";
import { Search } from "~/modules/yovlo/components/screens/search";
import { SettingsScreen } from "~/modules/yovlo/components/screens/settings";
import { Week } from "~/modules/yovlo/components/screens/week";
import { useAccount } from "~/modules/yovlo/lib/account";
import { AiNeedContext, useAiNeedState } from "~/modules/yovlo/lib/ai-need";
import { chatListStore } from "~/modules/yovlo/lib/chat-list";
import { needsDisclosure } from "~/modules/yovlo/lib/disclosure";
import { useFlagGuards } from "~/modules/yovlo/lib/flags";
import {
  useAiOk,
  useAutomation,
  useLocaleMirror,
  useSettings,
  useT,
} from "~/modules/yovlo/lib/hooks";
import { BRAND } from "~/modules/yovlo/lib/i18n";
import { useCloudSync } from "~/modules/yovlo/lib/sync";
import {
  setPaused,
  useActivityTracking,
  useSelectorBrokenTracking,
} from "~/modules/yovlo/lib/telemetry";
import { forgetUnsent } from "~/modules/yovlo/lib/unsent";

import type { Detail, Nav, Tab } from "~/modules/yovlo/components/panel/kit";

/** How the screen on show arrived: picks its enter animation. */
type Arrival = "none" | "tab" | "forward" | "back";

const TABS = [
  ["chats", Icons.MessagesSquare],
  ["dates", Icons.CalendarHeart],
] as const;

/** The shell: first run, or header + one screen + bottom navigation. */
export const App = () => {
  const { t, locale, rtl } = useT();
  useLocaleMirror();
  useFlagGuards();
  const account = useAccount();
  useCloudSync();
  useActivityTracking();
  useSelectorBrokenTracking();
  const settings = useSettings();
  const aiOk = useAiOk();
  const [tab, setTab] = useState<Tab>("chats");
  const [stack, setStack] = useState<Detail[]>([]);
  const [arrival, setArrival] = useState<Arrival>("none");
  const detail = stack.at(-1) ?? null;
  // Scroll offsets of the screens under the open detail, and the one to restore.
  const scrolls = useRef<number[]>([]);
  const restore = useRef<number | null>(null);
  const retry = useRef(0);
  /** The match just left with Back: its row gets the keyboard focus again. */
  const cameFrom = useRef<string | null>(null);

  const nav = useMemo<Nav>(
    () => ({
      tab,
      detail,
      go: (next) => {
        scrolls.current = [];
        restore.current = null;
        cameFrom.current = null;
        cancelAnimationFrame(retry.current);
        setArrival("tab");
        setStack([]);
        setTab(next);
        window.scrollTo(0, 0);
      },
      open: (next) => {
        cancelAnimationFrame(retry.current);
        cameFrom.current = null;
        scrolls.current.push(window.scrollY);
        setArrival("forward");
        // Coming back to a chat is not a new "Write a reply" tap.
        setStack((s) => [
          ...s.map((d) => (d.screen === "chat" ? { ...d, write: false } : d)),
          next,
        ]);
        window.scrollTo(0, 0);
      },
      back: () => {
        restore.current = scrolls.current.pop() ?? null;
        cameFrom.current =
          detail && "matchId" in detail ? detail.matchId : null;
        setArrival("back");
        setStack((s) => s.slice(0, -1));
      },
    }),
    [tab, detail],
  );

  // After the revealed screen has rendered, put it back where it was.
  // The list loads a moment after it mounts, so keep trying for a few frames.
  useLayoutEffect(() => {
    const target = restore.current;
    if (target === null) return;
    restore.current = null;
    let tries = 30;
    let isThere = false;
    const step = () => {
      // Once there, leave scrolling to the user while the row still loads.
      if (!isThere) window.scrollTo(0, target);
      isThere ||= Math.abs(window.scrollY - target) <= 1;
      tries -= 1;
      const row =
        cameFrom.current &&
        document.querySelector<HTMLElement>(
          `[data-match="${CSS.escape(cameFrom.current)}"]`,
        );
      if (row) {
        cameFrom.current = null;
        row.focus({ preventScroll: true });
      }
      retry.current =
        tries > 0 && (cameFrom.current || !isThere)
          ? requestAnimationFrame(step)
          : 0;
    };
    step();
  });

  // Delete all data returns here without a reload: forget the chat search and
  // anything typed but not sent too.
  const { onboarded } = settings;
  useEffect(() => {
    if (onboarded) return;
    chatListStore.reset();
    forgetUnsent();
  }, [onboarded]);

  // One job at a time: these two have their own main button at the bottom.
  const hasBar = detail?.screen !== "chat" && detail?.screen !== "plan";

  const screenKey = `${stack.length}:${
    detail
      ? `${detail.screen}${"matchId" in detail ? detail.matchId : ""}${"page" in detail ? detail.page : ""}`
      : tab
  }`;

  const need = useAiNeedState(
    account,
    screenKey,
    // Chats shows it once a draft has failed.
    detail !== null || (tab === "chats" && aiOk === false),
  );

  // Each keyed screen mounts once per navigation, including consecutive pushes.
  const focusScreen = useCallback(
    (node: HTMLDivElement | null) => {
      // Search puts the keyboard in its own field.
      if (arrival !== "none" && !node?.contains(document.activeElement))
        node?.focus({ preventScroll: true });
    },
    [arrival],
  );

  return (
    <div
      dir={rtl ? "rtl" : "ltr"}
      lang={locale}
      className="bg-background text-foreground min-h-screen font-sans"
    >
      {!settings.onboarded ? (
        <FirstRun />
      ) : needsDisclosure(settings) ? (
        // What YOVLO reads changed (or was never accepted): ask again.
        <div className="flex min-h-screen flex-col px-5 py-5">
          <Disclosure />
        </div>
      ) : (
        <NavContext.Provider value={nav}>
          {detail ? null : (
            <header className="flex flex-wrap items-center gap-1 px-4 py-3">
              <Icons.LogoText aria-hidden className="h-9 w-20 shrink-0" />
              <span className="sr-only">{BRAND}</span>
              <SiteSwitcher />
              <HeaderControls />
              <Button
                size="icon"
                variant="ghost"
                className={cn(HIT, "size-10")}
                onClick={() => nav.open({ screen: "settings" })}
                aria-label={t("settings.title")}
                title={t("settings.title")}
              >
                <Icons.Settings />
              </Button>
            </header>
          )}

          <main className={cn("px-4", hasBar && "pb-28", detail && "pt-3")}>
            <AiNeedContext.Provider value={need}>
              <Notices
                matchId={
                  detail && "matchId" in detail ? detail.matchId : undefined
                }
                isHome={!detail && tab === "chats"}
              />
              <div
                ref={focusScreen}
                tabIndex={-1}
                key={screenKey}
                data-arrival={arrival}
                className="yovlo-screen outline-none"
              >
                {detail?.screen === "chat" ? (
                  <ChatScreen
                    key={detail.matchId}
                    matchId={detail.matchId}
                    write={detail.write}
                  />
                ) : detail?.screen === "plan" ? (
                  <PlanDate matchId={detail.matchId} retry={detail.retry} />
                ) : detail?.screen === "settings" ? (
                  <SettingsScreen page={detail.page} />
                ) : detail?.screen === "search" ? (
                  <Search />
                ) : detail?.screen === "week" ? (
                  <Week />
                ) : tab === "chats" ? (
                  <Chats />
                ) : (
                  <Dates />
                )}
              </div>
            </AiNeedContext.Provider>
          </main>

          {/* The bar floats: people scroll behind it, never cut by a line. */}
          <div
            hidden={!hasBar}
            aria-hidden
            className="from-background pointer-events-none fixed inset-x-0 bottom-0 z-10 h-24 bg-linear-to-t from-30% to-transparent"
          />
          <nav
            aria-label={BRAND}
            hidden={!hasBar}
            className="fixed inset-x-4 bottom-4 z-10 flex justify-center gap-2.5 [&[hidden]]:hidden"
          >
            <div className="bg-card shadow-float flex min-w-0 rounded-full p-1.5">
              {TABS.map(([value, Icon]) => {
                const on = !detail && tab === value;
                return (
                  <button
                    key={value}
                    type="button"
                    aria-current={on ? "page" : undefined}
                    onClick={() => nav.go(value)}
                    className={cn(
                      "flex min-h-11 min-w-24 items-center justify-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors",
                      on
                        ? "bg-muted text-foreground"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <Icon aria-hidden className="size-5 shrink-0" />
                    {t(`tab.${value}`)}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              aria-label={t("chats.search")}
              title={t("chats.search")}
              aria-current={detail?.screen === "search" ? "page" : undefined}
              onClick={() => {
                chatListStore.reset();
                if (detail?.screen !== "search") nav.open({ screen: "search" });
              }}
              className="bg-card shadow-float hover:bg-muted flex size-14 shrink-0 items-center justify-center rounded-full transition-colors"
            >
              <Icons.Search aria-hidden className="size-5" />
            </button>
          </nav>
        </NavContext.Provider>
      )}
    </div>
  );
};

/** Pause / resume, shown while YOVLO acts by itself or is paused (Pause holds Send too). */
const HeaderControls = () => {
  const { t } = useT();
  const { actions } = useSettings();
  const { paused } = useAutomation();
  const automated = Object.values(actions).some((a) => a !== "off");
  const pauseLabel = paused ? t("status.resume") : t("status.pause");

  return (
    <div className="ms-auto flex items-center gap-1.5">
      {automated || paused ? (
        // Labelled, not a bare icon: the stop control for automation must be
        // obvious at a glance (visible system state, one tap to stop).
        <Button
          size="sm"
          variant={paused ? "default" : "outline"}
          className={cn(HIT, "h-9 gap-1.5 rounded-full px-3")}
          title={pauseLabel}
          onClick={() => void setPaused(!paused, "header")}
        >
          {paused ? <Icons.Play /> : <Icons.Pause />}
          {pauseLabel}
        </Button>
      ) : null}
    </div>
  );
};
