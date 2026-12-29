import { expect } from "@playwright/test";

import ar from "../../../../packages/i18n/src/translations/ar/extension.json" with { type: "json" };
import en from "../../../../packages/i18n/src/translations/en/extension.json" with { type: "json" };
import { test } from "../fixtures/extension";
import {
  brandTheme,
  expectNoA11yViolations,
  expectTheme,
  watchErrors,
} from "../helpers/a11y";

import type { BrowserContext, Page } from "@playwright/test";

const LEA = "614d3af97781dd0100876a90697fd15741aac4855a9ce68f";

const STORIES = {
  en: {
    copy: en,
    hers: "Lazy weekend, lots of coffee :)",
    reply: "Coffee sounds great, any favorite spot?",
    invite: "Want to get that coffee together?",
    yes: "Yes, that works!",
  },
  ar: {
    copy: ar,
    hers: "كان الأسبوع هادئ، مع قهوة كثيرة",
    reply: "القهوة فكرة حلوة، عندك مكان مفضل؟",
    invite: "نشرب القهوة سوا؟",
    yes: "إيه تمام، يناسبني",
  },
} as const;

/** The browser's own AI, already on this computer: it says what it is told. */
const browserAi = (context: BrowserContext, reply: string, invite: string) =>
  context.addInitScript(
    ([plain, date]) => {
      Object.defineProperty(globalThis, "LanguageModel", {
        value: {
          availability: () => Promise.resolve("available"),
          create: (options?: { initialPrompts?: { content: string }[] }) =>
            Promise.resolve({
              prompt: (text: string) =>
                Promise.resolve(
                  `${options?.initialPrompts?.[0]?.content} ${text}`.includes(
                    "suggests meeting",
                  )
                    ? date
                    : plain,
                ),
              destroy: () => undefined,
            }),
        },
      });
    },
    [reply, invite],
  );

/** The user's own Ollama: the browser's AI never writes Arabic. */
const ownAi = (context: BrowserContext, reply: string, invite: string) =>
  context.route("http://localhost:11434/**", (route) => {
    const request = route.request();
    return route.fulfill({
      json: request.url().endsWith("/api/tags")
        ? { models: [{ name: "llama3.2:latest" }] }
        : {
            message: {
              content: request.postData()?.includes("suggests meeting")
                ? invite
                : reply,
            },
          },
    });
  });

/** A made-up page with Tinder's chat markup, at Tinder's address: no live call. */
const tinderPage = (
  hers: string,
) => `<!doctype html><html><head><meta charset="utf-8"></head><body>
<aside><nav aria-label="Navigation Bar"></nav>
<a href="/app/messages/${LEA}" aria-label="Lea"><div id="link-description-1">Lea ${hers} Lea’s last message was: ${hers}</div></a>
</aside><main></main><script>
const said = [["received", ${JSON.stringify(hers)}]];
const main = document.querySelector("main");
const draw = () => {
  if (!location.pathname.startsWith("/app/messages/")) { main.textContent = "Tinder"; return; }
  if (!main.querySelector("form")) {
    main.innerHTML = '<nav aria-label="Lea"></nav><ol aria-label="Messages"></ol><form><textarea></textarea><button type="submit">Send</button></form>';
    main.querySelector("form").addEventListener("submit", (e) => {
      e.preventDefault();
      const box = main.querySelector("textarea");
      if (!box.value) return;
      said.push(["sent", box.value]); box.value = ""; draw();
    });
  }
  main.querySelector("ol").replaceChildren(...said.map(([who, text]) => {
    const li = document.createElement("li");
    li.innerHTML = '<div role="article"><div class="msg msgBackground--' + who + '"><span class="text"></span></div></div>';
    li.querySelector("span").textContent = text;
    return li;
  }));
};
document.querySelector("a").addEventListener("click", (e) => {
  e.preventDefault(); history.pushState({}, "", e.currentTarget.href); draw();
});
addEventListener("lea", (e) => { said.push(["received", e.detail]); draw(); });
draw();
</script></body></html>`;

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

for (const [locale, story] of Object.entries(STORIES))
  for (const mode of ["light", "dark"] as const)
    test(`from install to a planned date (${locale}, ${mode})`, async ({
      context,
      extensionId,
    }) => {
      test.slow(); // the whole way, on a page that is read every few seconds
      const { copy, hers, reply, invite, yes } = story;
      const isOwnAi = locale === "ar";
      await (isOwnAi ? ownAi : browserAi)(context, reply, invite);
      await context.route(/^https:\/\/([\w-]+\.)?tinder\.com\//, (route) =>
        route.fulfill({ contentType: "text/html", body: tinderPage(hers) }),
      );
      const tinder = await context.newPage();
      await tinder.goto("https://tinder.com/app/recs");
      const sent = tinder.locator(".msgBackground--sent");
      const page = await context.newPage();
      const errors = watchErrors(page);
      await page.setViewportSize({ width: 380, height: 760 });
      await page.goto(`chrome-extension://${extensionId}/sidepanel.html`);
      await page.evaluate((data) => chrome.storage.local.set(data), {
        settings: { locale, ...(isOwnAi && { ollamaModel: "llama3.2" }) },
        uiLocale: locale,
        theme: brandTheme(mode),
      });
      await page.reload();
      await expectTheme(page, mode);

      // First run: four taps with the browser's own AI (or, in Arabic, the
      // user's own, already set up), then on to Tinder.
      await page.getByRole("checkbox", { name: copy.onb.adult }).click();
      await button(page, copy.onb.start).click();
      await button(page, copy.disclosure.accept).click();
      await page
        .getByRole("button", {
          name: isOwnAi ? copy.onb.ai.skip : copy.onb.ai.computer,
        })
        .click();

      // Who needs me: Lea wrote last. Her chat opens on a real draft.
      await page.locator(`[data-match="${LEA}"]`).click({ timeout: 20_000 });
      const box = page.getByRole("textbox", { name: copy.chat.suggested });
      // A chat Tinder only listed so far: one tap shows it there,
      // YOVLO reads it and writes the draft.
      await expect(box).toHaveValue(reply, { timeout: 20_000 });
      await expect(box).toHaveAttribute("aria-busy", "false");
      // Nothing goes out before the tap.
      await expect(sent).toHaveCount(0);
      await expectNoA11yViolations(page, `journey draft (${locale}, ${mode})`);
      await button(page, copy.chat.send).click();
      await expect(sent).toHaveText([reply], { timeout: 20_000 });
      await expect(
        page.getByText(copy.chat.sentTo.replace("{{name}}", "Lea")).first(),
      ).toBeVisible({ timeout: 20_000 });

      // YOVLO leaves ten minutes between two messages to one person: let them pass.
      await page.evaluate(async () => {
        const { activity } = await chrome.storage.local.get<{
          activity: { at: number }[];
        }>("activity");
        await chrome.storage.local.set({
          activity: activity.map((a) => ({ ...a, at: a.at - 11 * 60_000 })),
        });
      });

      // Plan a date from the same chat, and send it with one more tap.
      await button(page, copy.chat.writeMore).click({ timeout: 20_000 });
      await button(page, copy.chat.ask).click();
      await page.getByRole("menuitem", { name: copy.chat.askOut }).click();
      await button(page, copy.plan.write).click();
      await expect(button(page, copy.chat.sendInvite)).toBeEnabled({
        timeout: 20_000,
      });
      await expect(sent).toHaveCount(1);
      await button(page, copy.chat.sendInvite).click();
      await expect(sent).toHaveText([reply, invite], { timeout: 20_000 });

      // She says yes; the user confirms; it is on Dates.
      await tinder.evaluate((text) => {
        dispatchEvent(new CustomEvent("lea", { detail: text }));
      }, yes);
      await button(page, copy.chat.confirm).click({ timeout: 20_000 });
      await button(page, copy.common.back).click();
      await button(page, copy.tab.dates).click();
      await expect(
        page.getByText(copy.date.confirmed, { exact: true }).first(),
      ).toBeVisible();
      expect(errors).toEqual([]);
      await page.close();
    });
