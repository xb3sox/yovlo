import { expect } from "@playwright/test";

import { test } from "../fixtures/extension";
import { saveRepliesOnAuto } from "../helpers/region";

import type { Page } from "@playwright/test";

const LEA = "a".repeat(24);
const NOA = "b".repeat(24);
const MIA = "c".repeat(24);
const PEOPLE = [
  [LEA, "Lea"],
  [NOA, "Noa"],
  [MIA, "Mia"],
] as const;

/** A made-up page with Tinder's chat links, at Tinder's address: no live call. */
const TINDER = `<!doctype html><body><aside>${PEOPLE.map(
  ([id, name]) =>
    `<a href="/app/messages/${id}" aria-label="${name}">${name}</a> `,
).join("")}</aside><main></main><script>
for (const a of document.querySelectorAll("a")) a.addEventListener("click", (e) => {
  e.preventDefault(); history.pushState({}, "", a.href);
});
</script></body>`;

const at = (id: string) => new RegExp(`/app/messages/${id}$`);

/** The browser's own AI is ready, and notes when it is asked. */
const browserAi = (page: Page) =>
  page.addInitScript(() => {
    Object.assign(globalThis, { asked: 0 });
    Object.defineProperty(globalThis, "LanguageModel", {
      value: {
        availability: () => Promise.resolve("available"),
        create: () =>
          Promise.resolve({
            prompt: () => {
              Object.assign(globalThis, { asked: 1 });
              return Promise.resolve("Written when asked");
            },
            destroy: () => undefined,
          }),
      },
    });
  });

const chat = ([matchId, name]: readonly [string, string]) => ({
  matchId,
  name,
  messages: [{ role: "them", content: `Hi, it is ${name}` }],
  updatedAt: Date.now(),
});

test("the panel and Tinder show the same chat", async ({
  context,
  extensionId,
}) => {
  test.slow(); // it waits out Tinder's two-second list check a few times
  await context.route(/^https:\/\/([\w-]+\.)?tinder\.com\//, (route) =>
    route.fulfill({ contentType: "text/html", body: TINDER }),
  );
  const page = await context.newPage();
  await browserAi(page);
  await page.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  const save = (data: object) =>
    page.evaluate((d) => chrome.storage.local.set(d), data);
  await save({
    settings: {
      onboarded: true,
      adult: true,
      disclosureAccepted: 1,
      locale: "en",
      aiProvider: "builtin",
    },
    conversations: PEOPLE.map(([matchId, name]) => ({
      matchId,
      name,
      messages: [{ role: "them", content: `Hi, it is ${name}` }],
      updatedAt: Date.now(),
      draft:
        matchId === MIA
          ? undefined
          : { text: `For ${name}`, at: Date.now(), options: [`For ${name}`] },
    })),
  });
  // Opened last, so it is the tab in view beside the panel.
  const tinder = await context.newPage();
  await tinder.goto(`https://tinder.com/app/messages/${NOA}`);
  await page.reload();

  const heading = page.getByRole("heading", { level: 1 });
  const box = page.locator("textarea");
  const link = (name: string) => tinder.getByRole("link", { name });
  const back = page.getByRole("button", { name: "Back", exact: true });
  /** Longer than the list check, which may still be opening an older chat. */
  const settle = () => page.waitForTimeout(3000);

  // Opened beside a chat: it starts on that reply.
  await expect(heading).toHaveAccessibleName("Noa");
  await back.click();
  await expect(heading).toHaveAccessibleName("3 to answer");

  // Panel to Tinder. Only the last message is repeated here.
  await page.locator(`[data-match="${LEA}"]`).click();
  await expect(heading).toHaveAccessibleName("Lea");
  await expect(page.getByText("Hi, it is Lea")).toBeVisible();
  await expect(tinder).toHaveURL(at(LEA));

  // Tinder to panel. The user's click stands, even over a chat the panel was
  // still opening, and words typed for Lea wait for her.
  await box.fill("My own words");
  await save({ opening: { matchId: LEA, at: Date.now() + 5000 } });
  await link("Noa").click();
  await expect(heading).toHaveAccessibleName("Noa");
  await expect(box).toHaveValue("For Noa");
  await settle();
  await expect(tinder).toHaveURL(at(NOA));
  await expect(heading).toHaveAccessibleName("Noa");
  await link("Lea").click();
  await expect(box).toHaveValue("My own words");

  // Following asks no AI for anything. A tap does.
  await link("Mia").click();
  await expect(heading).toHaveAccessibleName("Mia");
  await settle();
  await expect(box).toHaveValue("");
  expect(await page.evaluate(() => Reflect.get(globalThis, "asked"))).toBe(0);
  await page.getByRole("button", { name: "Write a reply" }).click();
  await expect(box).toHaveValue("Written when asked", { timeout: 20_000 });

  // One Back, however many chats were clicked.
  await back.click();
  await expect(heading).toHaveAccessibleName("3 to answer");

  // A click that is not the user's own moves nothing.
  await link("Lea").evaluate((a: HTMLElement) => a.click());
  await expect(tinder).toHaveURL(at(LEA));
  await settle();
  await expect(heading).toHaveAccessibleName("3 to answer");

  // Nor does any click take away a page the user is on.
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(heading).toHaveAccessibleName("Settings");
  await link("Noa").click();
  await expect(tinder).toHaveURL(at(NOA));
  await settle();
  await expect(heading).toHaveAccessibleName("Settings");
  await back.click();

  // A tap leaves Tinder where it is while a message is on its way.
  await save({
    outbox: { id: "1", matchId: NOA, text: "On its way", at: Date.now() },
  });
  await page.locator(`[data-match="${LEA}"]`).click();
  await expect(heading).toHaveAccessibleName("Lea");
  await settle();
  await expect(tinder).toHaveURL(at(NOA));
});

test("a new chat clicked in Tinder shows as soon as YOVLO has read it", async ({
  context,
  extensionId,
}) => {
  // Mia's link has no label, so the real list check, every two seconds, cannot
  // read her before the test saves her.
  const unread = TINDER.replace(' aria-label="Mia"', "");
  await context.route(/^https:\/\/([\w-]+\.)?tinder\.com\//, (route) =>
    route.fulfill({ contentType: "text/html", body: unread }),
  );
  const page = await context.newPage();
  await browserAi(page);
  await page.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  const save = (data: object) =>
    page.evaluate((d) => chrome.storage.local.set(d), data);
  await save({
    settings: {
      onboarded: true,
      adult: true,
      disclosureAccepted: 1,
      locale: "en",
      aiProvider: "builtin",
    },
    conversations: [chat(PEOPLE[1])],
  });
  const tinder = await context.newPage();
  await tinder.goto(`https://tinder.com/app/messages/${NOA}`);
  await page.reload();
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toHaveAccessibleName("Noa");

  await tinder.getByRole("link", { name: "Mia" }).click();
  await expect(tinder).toHaveURL(at(MIA));
  await page.waitForTimeout(1000);
  await expect(heading).toHaveAccessibleName("Noa");
  await save({ conversations: [chat(PEOPLE[1]), chat(PEOPLE[2])] });
  await expect(heading).toHaveAccessibleName("Mia");

  // Read again, but the user opens Settings while the panel still looks.
  await tinder.getByRole("link", { name: "Noa" }).click();
  await expect(heading).toHaveAccessibleName("Noa");
  await save({ conversations: [chat(PEOPLE[1])] });
  await tinder.getByRole("link", { name: "Mia" }).click();
  await expect(tinder).toHaveURL(at(MIA));
  await page.waitForTimeout(1000);
  await page.evaluate(() => {
    const query = chrome.tabs.query.bind(chrome.tabs);
    const slowly = async (info: chrome.tabs.QueryInfo) => {
      await new Promise((resolve) => setTimeout(resolve, 2500));
      return query(info);
    };
    Object.assign(chrome.tabs, { query: slowly });
  });
  await save({ conversations: [chat(PEOPLE[1]), chat(PEOPLE[2])] });
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(heading).toHaveAccessibleName("Settings");
  await page.waitForTimeout(3500);
  await expect(heading).toHaveAccessibleName("Settings");
});

test("Tinder stays on its chat while replies are automatic", async ({
  context,
  extensionId,
}) => {
  // The parts of a chat YOVLO reads, so it does not stop itself. The user wrote
  // last: nothing here is waiting to be sent.
  const readable = TINDER.replace(
    "<main></main>",
    `<main><ol aria-label="Messages"><li><div role="article"><div class="msg msgBackground--sent"><span class="text">See you then</span></div></div></li></ol><form><textarea></textarea><button type="submit">Send</button></form></main>`,
  );
  await context.route(/^https:\/\/([\w-]+\.)?tinder\.com\//, (route) =>
    route.fulfill({ contentType: "text/html", body: readable }),
  );
  const page = await context.newPage();
  await browserAi(page);
  await page.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  await page.evaluate((data) => chrome.storage.local.set(data), {
    settings: {
      onboarded: true,
      adult: true,
      disclosureAccepted: 1,
      locale: "en",
      aiProvider: "builtin",
    },
    conversations: PEOPLE.map(([matchId, name]) => ({
      matchId,
      name,
      messages: [
        matchId === NOA
          ? { role: "me", content: "See you then" }
          : { role: "them", content: `Hi, it is ${name}` },
      ],
      // Kept from Autopilot: home lists her for the user to answer.
      excluded: matchId === LEA,
      updatedAt: Date.now(),
    })),
  });
  await saveRepliesOnAuto(context, page);
  const tinder = await context.newPage();
  await tinder.goto(`https://tinder.com/app/messages/${NOA}`);
  await page.reload();
  const heading = page.getByRole("heading", { level: 1 });
  const back = page.getByRole("button", { name: "Back", exact: true });
  const lea = page.locator(`[data-match="${LEA}"]`);
  await expect(heading).toHaveAccessibleName("Noa");
  await back.click();

  await lea.click();
  await expect(heading).toHaveAccessibleName("Lea");
  await page.waitForTimeout(3000);
  await expect(tinder).toHaveURL(at(NOA));
  await expect(page.getByText("Auto is paused")).toHaveCount(0);

  // Paused, nothing can start by itself: the tap shows the chat again.
  await page.evaluate(() =>
    chrome.storage.local.set({ automation: { paused: true } }),
  );
  await back.click();
  await lea.click();
  await expect(tinder).toHaveURL(at(LEA));
});
