import { expect } from "@playwright/test";

import type { BrowserContext, Page } from "@playwright/test";

export interface Match {
  id: string;
  name: string;
  /** What they wrote; nothing yet for a new match. */
  said?: string;
}

/**
 * A made-up Tinder at Tinder's address: no live call, nobody real. Chats and
 * the swipe stack answer like the real page did in 2026-12: a new match has no
 * message list at all, and each card opens to a full profile.
 */
const html = (matches: Match[], cards: string[]) => `<!doctype html>
<html><head><meta charset="utf-8"></head><body>
<aside></aside><main></main><script>
const matches = ${JSON.stringify(matches)};
const cards = ${JSON.stringify(cards)};
const chats = Object.fromEntries(matches.map((m) => [m.id, m.said ? [["received", m.said]] : []]));
window.swiped = [];
let card = 0, isOpen = false;
const main = document.querySelector("main");
const el = (tag, attrs, ...children) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  e.append(...children);
  return e;
};
const chatId = () => location.pathname.split("/app/messages/")[1];
const list = () => document.querySelector("aside").replaceChildren(
  el("a", { href: "/app/recs" }, "Swipe"),
  ...matches.map(({ id, name }) => {
    const last = chats[id].at(-1);
    const who = last && (last[0] === "sent" ? "Your last message was: " : name + "\\u2019s last message was: ");
    return el("a", { href: "/app/messages/" + id, "aria-label": last ? name : name + ". Start chat." },
      ...(last ? [el("div", { id: "link-description-" + id }, name + " " + last[1] + " " + who + last[1])] : [name]));
  }),
);
const history_ = ({ id, name }) => chats[id].length
  ? el("ol", { "aria-label": "Conversation history" }, ...chats[id].map(([who, text]) =>
      el("li", {}, el("div", { role: "article" }, el("div", { class: "msg msgBackground--" + who }, el("span", { class: "text" }, text))))))
  : el("section", { "aria-labelledby": "chat-conversation-history-heading-:r0:" },
      el("h3", {}, "You Matched with " + name), el("time", {}, "2 days ago"));
const draw = () => {
  list();
  const match = matches.find((m) => m.id === chatId());
  if (match) {
    if (main.dataset.chat !== match.id) {
      main.dataset.chat = match.id;
      const form = el("form", {}, el("textarea", {}), el("button", { type: "submit" }, "Send"));
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        const box = form.querySelector("textarea");
        if (!box.value) return;
        chats[match.id].push(["sent", box.value]); box.value = ""; draw();
      });
      main.replaceChildren(el("nav", { "aria-label": match.name }), el("div", { id: "history" }), form);
    }
    main.querySelector("#history").replaceChildren(history_(match));
    return;
  }
  delete main.dataset.chat;
  main.replaceChildren(...(cards[card] ? [
    el("div", { style: "background-image:url(data:,);height:40px" }), el("p", {}, "Person " + card + " 26"), el("button", {}, "Open Profile"),
    ...(isOpen ? [el("p", {}, cards[card]), el("p", {}, "Report Person")] : []),
  ] : [el("p", {}, "Nobody new")]));
};
document.body.addEventListener("click", (e) => {
  const link = e.target.closest("a");
  if (!link) return;
  e.preventDefault(); history.pushState({}, "", link.href); draw();
});
addEventListener("popstate", draw);
document.body.addEventListener("keydown", (e) => {
  if (chatId() || !cards[card]) return;
  if (e.key === "ArrowUp") isOpen = true;
  if (e.key === "ArrowDown") isOpen = false;
  if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
    swiped.push([card, e.key === "ArrowRight" ? "like" : "skip"]); card++; isOpen = false;
  }
  draw();
});
addEventListener("reply", (e) => { chats[e.detail.id].push(["received", e.detail.text]); draw(); });
addEventListener("match", (e) => { matches.push(e.detail); chats[e.detail.id] = []; draw(); });
window.sentTo = (id) => chats[id].filter(([who]) => who === "sent").map(([, text]) => text);
draw();
</script></body></html>`;

interface TinderWindow {
  swiped: [number, "like" | "skip"][];
  sentTo: (id: string) => string[];
}

export const openTinder = async (
  context: BrowserContext,
  matches: Match[],
  cards: string[] = [],
) => {
  await context.route(/^https:\/\/([\w-]+\.)?tinder\.com\//, (route) =>
    route.fulfill({ contentType: "text/html", body: html(matches, cards) }),
  );
  const page = await context.newPage();
  await page.goto("https://tinder.com/app/recs");
  return {
    page,
    swiped: () =>
      page.evaluate(() => (window as unknown as TinderWindow).swiped),
    sentTo: (id: string) =>
      page.evaluate((to) => (window as unknown as TinderWindow).sentTo(to), id),
    /** Somebody new liked the user back. */
    match: (match: Match) =>
      page.evaluate((detail) => {
        dispatchEvent(new CustomEvent("match", { detail }));
      }, match),
    reply: (id: string, text: string) =>
      page.evaluate(
        (detail) => {
          dispatchEvent(new CustomEvent("reply", { detail }));
        },
        { id, text },
      ),
  };
};

/** Lets the wait between two likes or two messages to one person pass. */
export const letTimePass = async (page: Page, ms: number) => {
  // A like still being closed would save the old time over the new one.
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const { likeState } = await chrome.storage.local.get<{
          likeState?: { turnUntil?: number };
        }>("likeState");
        return likeState?.turnUntil ?? 0;
      }),
    )
    .toBeLessThan(Date.now());
  await page.evaluate(async (by) => {
    const { activity = [], likeState } = await chrome.storage.local.get<{
      activity?: { at: number }[];
      likeState?: { swipedAt?: number };
    }>(["activity", "likeState"]);
    await chrome.storage.local.set({
      activity: activity.map((a) => ({ ...a, at: a.at - by })),
      ...(likeState?.swipedAt && {
        likeState: { ...likeState, swipedAt: likeState.swipedAt - by },
      }),
    });
  }, ms);
};
