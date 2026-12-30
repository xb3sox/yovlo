import "~/lib/jitless";
import { defineContentScript } from "wxt/utils/define-content-script";

import { logger } from "@workspace/shared/logger";

import { Message, onMessage, sendMessage } from "~/lib/messaging";
import {
  AUTO_HOLD_MS,
  autoDraftTick,
  followOpening,
  nextAutoChat,
  sendTick,
} from "~/modules/yovlo/lib/auto-draft";
import {
  CANARY_EVERY_MS,
  NO_CANARY,
  canaryRound,
} from "~/modules/yovlo/lib/canary";
import { mayReadPage } from "~/modules/yovlo/lib/disclosure";
import { removeGlow, setGlow } from "~/modules/yovlo/lib/glow";
import { LIKE_IDLE_MS, likeTick } from "~/modules/yovlo/lib/likes";
import { learnsNow, watchOwnSwipes } from "~/modules/yovlo/lib/own-swipes";
import {
  DEFAULT_PLATFORM,
  PLATFORMS,
  activePlatform,
  requiredSiteHosts,
  waitFor,
} from "~/modules/yovlo/lib/platforms";
import { hasAuto, storage } from "~/modules/yovlo/lib/storage";
import { cardTraits } from "~/modules/yovlo/lib/taste";
import { syncMatchList, syncOpenThread } from "~/modules/yovlo/lib/tinder-sync";

import type { Platform } from "~/modules/yovlo/lib/platforms";

/** This tab's site; set from the page URL when the script starts. */
let platform: Platform = PLATFORMS[DEFAULT_PLATFORM];

/** Pages the panel may open in place: Tinder's own /app/… routes only. */
const SAFE_PATH = /^\/app\/[\w/-]{1,80}$/;

/**
 * False once the extension was reloaded or updated: this old copy of the
 * script is orphaned and every extension API throws "context invalidated".
 */
const alive = () => Boolean(chrome.runtime?.id);

/** Autopilot opens chats only after the user left Tinder alone this long. */
const IDLE_BEFORE_ROUND = 90_000;

/**
 * Shows a Tinder /app/… page like a tap on its own link (no reload). Chats
 * listed under the sidebar's Messages tab switch it first.
 */
const goTo = async (path: string) => {
  if (location.pathname === path) return true;
  const linkTo = () =>
    document.querySelector<HTMLAnchorElement>(`a[href="${CSS.escape(path)}"]`);
  if (!linkTo() && platform.isConversationPage(`${platform.origin}${path}`)) {
    // Sidebar on Matches: its 2nd tab (Messages, any language) lists chats.
    const tabs = [...document.querySelectorAll<HTMLElement>('[role="tab"]')];
    tabs[1]?.click();
    await waitFor(() => Boolean(linkTo()), 1500);
  }
  const link = linkTo();
  if (!link) return false;
  link.click();
  return waitFor(() => location.pathname === path, 2000);
};

/** Runs `tick` every `ms` while the extension lives, logging (not dying on) failures. */
const every = (ms: number, name: string, tick: () => Promise<unknown>) => {
  void (async () => {
    while (alive()) {
      await new Promise((r) => setTimeout(r, ms));
      if (!alive()) return; // reloaded: the new copy takes over, quietly
      // Nothing is read from the page until the data disclosure is accepted.
      if (!(await mayReadPage().catch(() => false))) continue;
      await tick().catch((error: unknown) => {
        if (alive()) logger.warn(`[yovlo] ${name} failed`, error);
      });
    }
  })();
};

export default defineContentScript({
  // Install-time sites; optional ones are registered when turned on.
  matches: requiredSiteHosts(),
  runAt: "document_idle",

  main() {
    platform = activePlatform(location.href);
    // "My type" learns from the user's own swipes, only while it is picked.
    let isLearning = false;
    const stopWatching = watchOwnSwipes(document, {
      isOn: () => isLearning,
      onSwipe: (text, isLike) =>
        void storage
          .learnSwipe(cardTraits(text), isLike)
          .catch(() => undefined),
    });

    // The edge glow: on while YOVLO acts by itself, off when paused.
    // Both follow storage changes (no polling) and end once the extension reloads.
    const syncState = () => {
      if (!alive()) {
        chrome.storage.onChanged.removeListener(onStorage);
        stopWatching();
        removeGlow();
        return;
      }
      void (async () => {
        const [settings, automation] = await Promise.all([
          storage.getSettings(),
          storage.getAutomation(),
        ]);
        isLearning =
          platform.id === "tinder" && learnsNow(settings, automation);
        setGlow(!automation.paused && hasAuto(settings.actions));
      })().catch(() => undefined);
    };
    const onStorage = (changes: Record<string, unknown>, area: string) => {
      if (
        area === "local" &&
        ("settings" in changes ||
          "automation" in changes ||
          "killSwitches" in changes ||
          "autoRegion" in changes ||
          "checkedFor" in changes ||
          "tinderChanged" in changes)
      )
        syncState();
    };
    chrome.storage.onChanged.addListener(onStorage);
    syncState();
    // A region answer also runs out with no storage change.
    every(60_000, "state", () => Promise.resolve(syncState()));

    // Panel → "are you there?": no answer means this tab needs a refresh.
    onMessage(Message.PING, () => true);

    // Panel → "show this page": switch like a click in Tinder, no reload.
    // A chat opened this way sends a queued panel message at once.
    onMessage(Message.OPEN_PATH, async ({ data: path, sender }) => {
      if (sender.id !== chrome.runtime.id || !SAFE_PATH.test(path))
        return false;
      if (!(await goTo(path))) return false;
      if (platform.isConversationPage(location.href)) {
        void (async () => {
          // Composer up = thread rendered: sync it, then send without waiting a tick.
          await waitFor(() => platform.composerValue(document) !== null, 3000);
          await syncOpenThread(document, location.href);
          await sendTick(document);
        })().catch((error: unknown) =>
          logger.warn("[yovlo] open send failed", error),
        );
      }
      return true;
    });

    // Tinder → panel: the panel follows the chats the user clicks. YOVLO's own
    // clicks are not trusted events, so it never follows itself.
    window.addEventListener(
      "click",
      (e) => {
        if (!e.isTrusted || !alive() || !(e.target instanceof Element)) return;
        // A new tab or window is not this chat being shown.
        if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
        const link = e.target.closest<HTMLAnchorElement>("a[href]");
        const matchId = link ? platform.matchId(link.href) : "";
        if (!matchId) return;
        void mayReadPage()
          .then(async (may) => {
            if (!may) return undefined;
            // Their click wins over a chat the panel is still opening.
            if (await storage.getOpening()) await storage.setOpening(null);
            return sendMessage(Message.CHAT_OPENED, matchId);
          })
          // The panel is closed: nobody to tell.
          .catch(() => undefined);
      },
      true,
    );

    // Autopilot's chat round: when the user has left Tinder alone a while,
    // open one chat that has a ready, safe draft, let it send, come back.
    let lastInput = Date.now();
    for (const type of ["pointerdown", "keydown", "wheel"] as const)
      window.addEventListener(
        type,
        (e) => {
          if (e.isTrusted) lastInput = Date.now();
        },
        true,
      );
    // One pair of hands: no chat opens while a card is being read.
    let isLiking = false;
    every(45_000, "chat round", async () => {
      await waitFor(() => !isLiking, 15_000);
      if (
        isLiking ||
        document.hidden ||
        Date.now() - lastInput < IDLE_BEFORE_ROUND
      )
        return;
      const [settings, automation, conversations, log] = await Promise.all([
        storage.getSettings(),
        storage.getAutomation(),
        storage.getConversations(),
        storage.getSendLog(),
      ]);
      if (automation.paused || platform.composerValue(document)) return;
      const next = nextAutoChat(
        conversations,
        settings,
        log.activity,
        Date.now(),
        log.outbox,
        log.sends,
      );
      if (!next) return;
      const back = location.pathname;
      const path = `/app/messages/${next.matchId}`;
      if (back === path || !(await goTo(path))) return;
      await waitFor(() => platform.composerValue(document) !== null, 3000);
      await syncOpenThread(document, location.href);
      await sendTick(document);
      // The first tick opens the panel's cancel window; send once it's over.
      if ((await storage.getAutoHold())?.matchId === next.matchId) {
        await new Promise((r) => setTimeout(r, AUTO_HOLD_MS + 500));
        await sendTick(document);
      }
      await new Promise((r) => setTimeout(r, 2500));
      // Back where the user left it (the swipe stack resumes there).
      if (
        location.pathname === path &&
        Date.now() - lastInput >= IDLE_BEFORE_ROUND
      )
        history.back();
    });

    // Sync the open thread, then send (panel Send / autopilot) on fresh state.
    every(1500, "sync", async () => {
      if (!platform.isConversationPage(location.href)) return;
      await syncOpenThread(document, location.href);
      await sendTick(document);
    });

    every(20_000, "auto-draft", autoDraftTick);

    // Like for me: one card at a time, at the pace the user picked (`likeGap`),
    // and never while they are on it.
    every(1000, "like", async () => {
      if (platform.id !== "tinder") return;
      isLiking = true;
      await likeTick(
        document,
        () => Date.now() - lastInput < LIKE_IDLE_MS,
      ).finally(() => (isLiking = false));
    });

    // DOM canary: Tinder's markup changed → auto pauses until it reads again.
    let canary = NO_CANARY;
    every(CANARY_EVERY_MS, "canary", async () => {
      if (platform.id !== "tinder") return;
      canary = await canaryRound(document, canary);
    });

    // Mirror tinder's match/chat list. Tinder's own UI stays untouched:
    // everything YOVLO knows shows in the side panel, never on the page.
    for (const el of document.querySelectorAll("[data-yovlo-badge]"))
      el.remove();
    every(2000, "list", async () => {
      await followOpening(document);
      // The open thread first: the list leaves its messages alone.
      if (platform.isConversationPage(location.href))
        await syncOpenThread(document, location.href);
      await syncMatchList(document);
    });

    // Logged out: the panel says "Log in to Tinder" instead of acting.
    every(2000, "login check", async () => {
      const loggedOut = platform.loggedOutState(document);
      if (loggedOut === null) return; // neutral page: leave the flag alone
      if ((await storage.getTinderLoggedOut()) !== loggedOut)
        await storage.setTinderLoggedOut(loggedOut);
    });

    // Onboarding import: the user's own profile page → goal + preferences (read-only).
    every(2000, "profile import", async () => {
      if (!platform.isOwnProfilePage(location.href)) return;
      const parsed = platform.parseProfileText(
        document.querySelector("main")?.innerText ?? "",
      );
      const saved = await storage.getProfile();
      if (!parsed.lookingFor && !parsed.interests.length) return; // page still loading
      if (
        saved &&
        JSON.stringify({ ...saved, importedAt: 0 }) ===
          JSON.stringify({ ...parsed, importedAt: 0 })
      )
        return;
      await storage.setProfile({ ...parsed, importedAt: Date.now() });
    });
  },
});
