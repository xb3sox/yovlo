import { Message, sendMessage } from "~/lib/messaging";
import { needsSwipePage } from "~/modules/yovlo/lib/lifecycle";
import { activePlatform } from "~/modules/yovlo/lib/platforms";
import { BUSY_MS } from "~/modules/yovlo/lib/sends";
import { storage } from "~/modules/yovlo/lib/storage";
import { isRecsPage } from "~/modules/yovlo/lib/tinder";

/** The site the panel drives (one today; picked by the user later). */
const platform = activePlatform();

/**
 * Shows a tinder page in the user's existing tinder tab (focusing it), or
 * opens one. The panel controls; the actions happen in tinder.
 */
/** Tinder allows one active tab: the one used last (a full load reclaims it). */
export const tinderTab = async () =>
  (
    await chrome.tabs.query({
      url: platform.tabUrls,
    })
  ).sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0))[0];

/**
 * The Tinder tab that stopped answering, if it did: YOVLO was updated or
 * installed after it opened, or the browser put it to sleep. Only a refresh
 * helps.
 */
export const silentTinder = async () => {
  const tab = await tinderTab();
  if (tab?.id === undefined || tab.status === "loading") return null;
  const listens = await Promise.race([
    sendMessage(Message.PING, undefined, tab.id).catch(() => false),
    new Promise<false>((r) => setTimeout(() => r(false), 2500)),
  ]);
  return listens ? null : tab.id;
};

/** Asked again first: the tab in use may be another one by now, and fine. */
export const refreshTinder = async () => {
  const id = await silentTinder();
  if (id !== null) await chrome.tabs.reload(id);
};

const openTinder = async (path: string) => {
  const url = `${platform.origin}${path}`;
  const tab = await tinderTab();

  if (tab?.id === undefined) {
    await chrome.tabs.create({ url });
    return;
  }

  // Fast path: the tinder tab switches pages itself, like a click in
  // Tinder (no reload). A full load only when it can't (old or idle tab).
  const inPlace = await Promise.race([
    sendMessage(Message.OPEN_PATH, path, tab.id).catch(() => false),
    new Promise<false>((r) => setTimeout(() => r(false), 2500)),
  ]);
  await chrome.tabs.update(
    tab.id,
    inPlace ? { active: true } : { url, active: true },
  );
  await chrome.windows.update(tab.windowId, { focused: true });
};

export const openChat = (matchId?: string) => {
  if (matchId) void storage.setOpening({ matchId, at: Date.now() });
  void openTinder(
    matchId ? platform.paths.thread(matchId) : platform.paths.recs,
  );
};

/** The Tinder tab in view beside this panel, if there is one. */
const tabInView = async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab && platform.matches(tab.url) ? tab : null;
};

/** The chat Tinder shows beside the panel ("" when none). */
export const chatInView = async () =>
  platform.matchId((await tabInView())?.url ?? "");

/**
 * A chat opened in the panel opens in Tinder beside it, where its messages
 * are. In place only: no reload, no other tab or window. Not while a message
 * is queued or on its way (it needs its own chat open), not while replies are
 * automatic (a look at a draft must not start its countdown), and not off the
 * swipe page while Like for me works there.
 */
export const showInTinder = async (matchId: string) => {
  const tab = await tabInView();
  if (!tab?.id || !tab.url || platform.matchId(tab.url) === matchId) return;
  const [{ outbox }, { actions }, { paused }, isLoggedOut] = await Promise.all([
    storage.getSendLog(),
    storage.getSettings(),
    storage.getAutomation(),
    storage.getTinderLoggedOut(),
  ]);
  const worksAlone =
    !paused &&
    (actions.chat === "auto" ||
      actions.followUp === "auto" ||
      (actions.like === "auto" && isRecsPage(tab.url)));
  // Queued counts too: Tinder may not have typed it yet.
  const isSending =
    outbox && !outbox.failed && Date.now() - outbox.at < BUSY_MS;
  if (isLoggedOut || worksAlone || isSending) return;
  await sendMessage(
    Message.OPEN_PATH,
    platform.paths.thread(matchId),
    tab.id,
  ).catch(() => false);
};

/** First run done: on to Tinder, off the profile page the import opened. */
export const openAfterFirstRun = async () => {
  const tab = await tinderTab();
  if (tab?.id === undefined || needsSwipePage(tab.url)) {
    // A profile import still reading its page: let it finish first.
    if (tab?.url && platform.isOwnProfilePage(tab.url))
      for (let i = 0; i < 12 && !(await storage.getProfile()); i++)
        await new Promise((r) => setTimeout(r, 500));
    return openTinder(platform.paths.recs);
  }
  await chrome.tabs.update(tab.id, { active: true });
  await chrome.windows.update(tab.windowId, { focused: true });
};

/** Opens the user's own tinder profile; the content script imports it. */
export const openTinderProfile = () => void openTinder(platform.paths.profile);

/** Reverse image search (Google Lens) of a match's photo: is it someone else's? */
export const checkPhoto = (photo: string) =>
  void chrome.tabs.create({
    url: `https://lens.google.com/uploadbyurl?url=${encodeURIComponent(photo)}`,
  });
