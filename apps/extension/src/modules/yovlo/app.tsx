import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { storage as browserStorage } from "wxt/utils/storage";

import { cn } from "@workspace/ui";
import { Button } from "@workspace/ui-web/button";
import { Icons } from "@workspace/ui-web/icons";

import { Message, onMessage } from "~/lib/messaging";
import { Disclosure } from "~/modules/yovlo/components/panel/disclosure";
import { HIT, NavContext } from "~/modules/yovlo/components/panel/kit";
import { Notices } from "~/modules/yovlo/components/panel/notices";
import {
  chatInView,
  showInTinder,
} from "~/modules/yovlo/components/panel/shared";
import { SiteSwitcher } from "~/modules/yovlo/components/panel/sites";
import { Autopilot } from "~/modules/yovlo/components/screens/autopilot";
import { ChatScreen } from "~/modules/yovlo/components/screens/chat";
import { Chats } from "~/modules/yovlo/components/screens/chats";
import { Dates } from "~/modules/yovlo/components/screens/dates";
import { FirstRun } from "~/modules/yovlo/components/screens/first-run";
import { PlanDate } from "~/modules/yovlo/components/screens/plan-date";
import { Search } from "~/modules/yovlo/components/screens/search";
import { SettingsScreen } from "~/modules/yovlo/components/screens/settings";
import { Week } from "~/modules/yovlo/components/screens/week";
import { useAccount } from "~/modules/yovlo/lib/account";
import { useAccountWatch } from "~/modules/yovlo/lib/account-watch";
import { AiNeedContext, useAiNeedState } from "~/modules/yovlo/lib/ai-need";
import { chatListStore } from "~/modules/yovlo/lib/chat-list";
import { needsDisclosure } from "~/modules/yovlo/lib/disclosure";
import { useFlagGuards } from "~/modules/yovlo/lib/flags";
import {
  useAiOk,
  useLocaleMirror,
  useSettings,
  useT,
} from "~/modules/yovlo/lib/hooks";
import { BRAND } from "~/modules/yovlo/lib/i18n";
import { KEYS, storage } from "~/modules/yovlo/lib/storage";
import { useCloudSync } from "~/modules/yovlo/lib/sync";
import {
  useActivityTracking,
  useSelectorBrokenTracking,
} from "~/modules/yovlo/lib/telemetry";
import { forgetUnsent } from "~/modules/yovlo/lib/unsent";

import type { Detail, Nav } from "~/modules/yovlo/components/panel/kit";
import type { Conversation } from "~/modules/yovlo/lib/storage";

/** How the screen on show arrived: picks its enter animation. */
type Arrival = "none" | "tab" | "forward" | "back";

/** The shell: first run, or home, or one screen with Back. */
export const App = () => {
  const { t, locale, rtl } = useT();
  useLocaleMirror();
  useFlagGuards();
  const account = useAccount();
  useAccountWatch();
  useCloudSync();
  useActivityTracking();
  useSelectorBrokenTracking();
  const settings = useSettings();
  const aiOk = useAiOk();
  const [stack, setStack] = useState<Detail[]>([]);
  const [arrival, setArrival] = useState<Arrival>("none");
  const detail = stack.at(-1) ?? null;
  // A chat keeps its reply at the bottom; home fills the panel too.
  const isFull = !detail || detail.screen === "chat";
  // Scroll offsets of the screens under the open detail, and the one to restore.
  const scrolls = useRef<number[]>([]);
  const restore = useRef<number | null>(null);
  const retry = useRef(0);
  /** The match just left with Back: its row gets the keyboard focus again. */
  const cameFrom = useRef<string | null>(null);
  /** Clicked in Tinder before YOVLO has read it: shown once it is there. */
  const [awaited, setAwaited] = useState<string | null>(null);

  const nav = useMemo<Nav>(
    () => ({
      detail,
      home: () => {
        setAwaited(null);
        scrolls.current = [];
        restore.current = null;
        cameFrom.current = null;
        cancelAnimationFrame(retry.current);
        setArrival("tab");
        setStack([]);
        window.scrollTo(0, 0);
      },
      open: (next) => {
        setAwaited(null);
        cancelAnimationFrame(retry.current);
        cameFrom.current = null;
        scrolls.current.push(window.scrollY);
        setArrival("forward");
        if (next.screen === "chat") void showInTinder(next.matchId);
        // Coming back to a chat is not a new "Write a reply" tap.
        setStack((s) => [
          ...s.map((d) => (d.screen === "chat" ? { ...d, write: false } : d)),
          next,
        ]);
        window.scrollTo(0, 0);
      },
      back: () => {
        setAwaited(null);
        restore.current = scrolls.current.pop() ?? null;
        cameFrom.current =
          detail && "matchId" in detail ? detail.matchId : null;
        setArrival("back");
        setStack((s) => s.slice(0, -1));
      },
    }),
    [detail],
  );

  // The panel shows the reply for the chat open in Tinder. Only from home or
  // another chat: a plan, a setting or a search is never taken away.
  const canFollow = !detail || detail.screen === "chat";
  const shown = detail?.screen === "chat" ? detail.matchId : null;
  /** Where the panel is now: a slow look must not undo a tap made since. */
  const place = useRef({ canFollow, shown });
  useLayoutEffect(() => {
    place.current = { canFollow, shown };
  }, [canFollow, shown]);
  const follow = useCallback(
    async (matchId: string) => {
      if (!canFollow || !matchId) return;
      const isKnown =
        matchId === shown ||
        (await storage.getConversations()).some((c) => c.matchId === matchId);
      const now = place.current;
      if (!now.canFollow || now.shown !== shown) return;
      setAwaited(isKnown ? null : matchId);
      if (!isKnown || matchId === shown) return;
      if (!shown) scrolls.current.push(window.scrollY);
      setArrival("tab");
      setStack((s) => [
        ...(shown ? s.slice(0, -1) : s),
        { screen: "chat", matchId },
      ]);
      window.scrollTo(0, 0);
    },
    [canFollow, shown],
  );
  useEffect(
    () =>
      onMessage(Message.CHAT_OPENED, async ({ data: matchId, sender }) => {
        if (sender.id !== chrome.runtime.id) return;
        const { id } = await chrome.windows.getCurrent();
        if (sender.tab?.windowId === id) await follow(matchId);
      }),
    [follow],
  );

  useEffect(() => {
    if (!awaited) return;
    const look = async (list: Conversation[] | null) => {
      if (!list?.some((c) => c.matchId === awaited)) return;
      // Still the chat on show in Tinder, or they have moved on.
      if ((await chatInView()) === awaited) await follow(awaited);
      else setAwaited((now) => (now === awaited ? null : now));
    };
    const stop = browserStorage.watch<Conversation[]>(
      `local:${KEYS.conversations}`,
      (list) => void look(list),
    );
    // It may have arrived just before the watch began.
    void storage.getConversations().then(look);
    return stop;
  }, [awaited, follow]);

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

  // Opened beside a chat: start on its reply. Once, and only from home.
  const hasLooked = useRef(false);
  const isReady = onboarded && !needsDisclosure(settings);
  useEffect(() => {
    if (!isReady || hasLooked.current) return;
    hasLooked.current = true;
    void chatInView().then(follow);
  }, [isReady, follow]);

  const screenKey = `${stack.length}:${
    detail
      ? `${detail.screen}${"matchId" in detail ? detail.matchId : ""}${"page" in detail ? detail.page : ""}`
      : "home"
  }`;

  const need = useAiNeedState(
    account,
    screenKey,
    // Chats shows it once a draft has failed.
    detail !== null || aiOk === false,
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
      className="bg-background text-foreground flex min-h-screen flex-col font-sans"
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
            <header className="yovlo-top flex flex-wrap items-center gap-1 py-2 ps-4 pe-2">
              <Icons.LogoText aria-hidden className="h-9 w-20 shrink-0" />
              <span className="sr-only">{BRAND}</span>
              <SiteSwitcher />
              <span className="ms-auto" />
              <Button
                size="icon"
                variant="ghost"
                className={cn(HIT, "size-10")}
                onClick={() => {
                  chatListStore.reset();
                  nav.open({ screen: "search" });
                }}
                aria-label={t("chats.search")}
                title={t("chats.search")}
              >
                <Icons.Search />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className={cn(HIT, "size-10")}
                onClick={() => nav.open({ screen: "dates" })}
                aria-label={t("tab.dates")}
                title={t("tab.dates")}
              >
                <Icons.CalendarHeart />
              </Button>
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

          <main
            className={cn(
              "px-4 pt-3",
              isFull && "flex flex-1 flex-col",
              // These two end in their own button.
              detail &&
                detail.screen !== "chat" &&
                detail.screen !== "plan" &&
                "pb-6",
            )}
          >
            <AiNeedContext.Provider value={need}>
              <Notices
                matchId={
                  detail && "matchId" in detail ? detail.matchId : undefined
                }
                isPlan={detail?.screen === "plan"}
                isHome={!detail}
                isAutopilot={detail?.screen === "autopilot"}
              />
              <div
                ref={focusScreen}
                tabIndex={-1}
                key={screenKey}
                data-arrival={arrival}
                className={cn(
                  "yovlo-screen outline-none",
                  isFull && "flex flex-1 flex-col",
                )}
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
                ) : detail?.screen === "autopilot" ? (
                  <Autopilot />
                ) : detail?.screen === "dates" ? (
                  <Dates />
                ) : (
                  <Chats />
                )}
              </div>
            </AiNeedContext.Provider>
          </main>
        </NavContext.Provider>
      )}
    </div>
  );
};
