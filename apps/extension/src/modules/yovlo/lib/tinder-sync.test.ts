// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";

import { storage } from "./storage";
import { syncMatchList, syncOpenThread } from "./tinder-sync";

const ID = "0123456789abcdef01234567";
const URL = `https://tinder.com/app/messages/${ID}`;
const LISTED = "Sam liked your message";

const page = (thread: string) => {
  document.body.innerHTML = `<a href="/app/messages/${ID}" aria-label="Sam"><div id="link-description-1">Sam ${LISTED} Sam’s last message was: ${LISTED}</div></a><nav aria-label="Sam"></nav>${thread}`;
};
const THREAD = `<ol aria-label="Conversation"><div role="article"><div class="msg msgBackground--received"><span class="text">hey</span></div></div></ol>`;

/** Both page loops, every 2 seconds. */
const watch = async (seconds: number) => {
  for (let i = 0; i < seconds; i += 2) {
    vi.setSystemTime(Date.now() + 2000);
    await syncOpenThread(document, URL);
    await syncMatchList(document);
  }
};
const saved = async () =>
  (await storage.getConversations())[0]?.messages.map((m) => m.content);

describe("a list line the open chat does not show", () => {
  beforeEach(async () => {
    fakeBrowser.reset();
    vi.useFakeTimers({ now: Date.now(), toFake: ["Date"] });
    vi.stubGlobal("location", { href: URL, protocol: "https:" });
    await storage.updateConversations(() => [
      {
        matchId: ID,
        name: "Sam",
        messages: [
          { role: "them", content: "hey" },
          { role: "them", content: LISTED, fromList: true },
        ],
        listed: { role: "them", content: LISTED },
        updatedAt: 0,
      },
    ]);
  });

  it("stays as long as the thread does not load", async () => {
    page("");
    await watch(40);
    expect(await saved()).toEqual(["hey", LISTED]);
  });

  it("goes once the thread was there for a while", async () => {
    page(THREAD);
    await watch(6);
    expect(await saved()).toEqual(["hey", LISTED]);
    await watch(10);
    expect(await saved()).toEqual(["hey"]);
  });
});
