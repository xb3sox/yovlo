import { expect, test } from "@playwright/test";
import { createRequire } from "node:module";

import { dismissPreviewConsent } from "../helpers/preview-consent";

import type { Page, Request } from "@playwright/test";

/** The home page opens as a message the visitor can send. */
const HOME = {
  en: {
    path: "/",
    draft: "Draft, not sent",
    send: "Send",
    sent: "Sent by you",
    again: "Again",
    nothingLeaves: "Nothing leaves this page",
    madeUp: "AI-made pictures, not users, and the chats are made up",
    region: "not available in the EU, EEA and UK",
  },
  ar: {
    path: "/ar",
    draft: "مسودة، لم تُرسل",
    send: "أرسل",
    sent: "أرسلتها أنت",
    again: "مرة أخرى",
    nothingLeaves: "لا يخرج شيء من هذه الصفحة",
    madeUp: "وليسوا مستخدمين، والمحادثات خيالية",
    region: "غير متاح في الاتحاد الأوروبي",
  },
} as const;

const WIDTHS = [390, 768, 1440] as const;
const SCHEMES = ["light", "dark"] as const;
const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");

const demo = (page: Page) => page.locator("#hero");
const bubble = (page: Page) => demo(page).locator("[data-sample]");

const send = (page: Page) => demo(page).locator("[data-part=send]");

/** The pictures of this page, and nothing from anywhere else. */
const OWN_PICTURE = /(\/|%2F)images(\/|%2F)home(\/|%2F)[a-z-]+\.(webp|svg)/;

/** One press is enough: the button waits until it can answer. */
const sendWith = async (page: Page, press: () => Promise<void>) => {
  await expect(send(page)).toBeEnabled();
  await press();
  await expect(bubble(page)).toHaveAttribute("data-sample", "sent");
};

for (const [locale, words] of Object.entries(HOME))
  for (const width of WIDTHS)
    for (const colorScheme of SCHEMES)
      test(`home tells the story, loads only its own pictures, no axe finding (${locale}, ${width}, ${colorScheme})`, async ({
        page,
      }) => {
        const problems: string[] = [];
        const pictures: string[] = [];
        page.on("console", (message) => {
          if (
            ["error", "warning"].includes(message.type()) &&
            // Firefox notes the body direction the consent banner needs in
            // Arabic (globals.css); it is on every page and harmless.
            !message.text().includes("css-writing-modes-3/#principal-flow")
          )
            problems.push(message.text());
        });
        page.on("pageerror", (error) => problems.push(error.message));
        page.on("request", (request) => {
          if (
            request.resourceType() === "image" &&
            // The browser's own tab icon: Firefox asks for the Apple one too.
            !/\/(icon\.svg|apple-icon\.png)/.test(request.url())
          )
            pictures.push(request.url());
        });

        await page.emulateMedia({ colorScheme });
        await page.setViewportSize({ width, height: 900 });
        await page.goto(words.path);
        await dismissPreviewConsent(page);

        await expect(
          demo(page).getByText(words.draft, { exact: true }),
        ).toBeVisible();
        await expect(
          page.locator("main").getByText(words.madeUp),
        ).toBeVisible();
        await expect(
          page.locator("#safety").getByText(words.region),
        ).toBeVisible();

        // Lazy pictures load on the way down.
        await page.evaluate(async () => {
          for (let y = 0; y < document.body.scrollHeight; y += 600) {
            window.scrollTo(0, y);
            await new Promise((done) => setTimeout(done, 30));
          }
        });
        await page.waitForLoadState("networkidle");
        expect(pictures.filter((url) => !OWN_PICTURE.test(url))).toEqual([]);
        expect(
          await page.evaluate(
            () =>
              document.documentElement.scrollWidth -
              document.documentElement.clientWidth,
          ),
        ).toBeLessThanOrEqual(0);

        await page.addScriptTag({ path: axePath });
        const findings = await page.evaluate(async () => {
          const { axe } = window as unknown as {
            axe: typeof import("axe-core");
          };
          const { violations } = await axe.run(document);
          return violations.map(
            ({ id, nodes }) => `${id}: ${nodes[0]?.target.join(" ")}`,
          );
        });
        expect(findings).toEqual([]);
        expect(problems).toEqual([]);
      });

for (const [locale, words] of Object.entries(HOME))
  test(`the keyboard sends the sample, and starts it again (${locale})`, async ({
    page,
  }) => {
    await page.goto(words.path);
    await dismissPreviewConsent(page);
    const button = send(page);
    await expect(button).toHaveAccessibleName(words.send);
    // Nothing is read out before the visitor acts.
    const spoken = demo(page).getByRole("status");
    await expect(spoken).toHaveText("");

    await expect(
      page.locator("#how").getByText(words.nothingLeaves),
    ).toBeVisible();

    await expect(button).toBeEnabled();
    await button.focus();
    await sendWith(page, () => page.keyboard.press("Enter"));
    await expect(button).toBeFocused();
    await expect(button).toHaveAccessibleName(words.again);
    await expect(spoken).toContainText(words.sent);
    await expect(demo(page).getByText(words.draft)).toHaveCount(0);

    await page.keyboard.press("Space");
    await expect(bubble(page)).toHaveAttribute("data-sample", "draft");
    await expect(button).toBeFocused();
    await expect(spoken).toHaveText("");
  });

test("the sample asks for nothing, keeps nothing and works offline", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await dismissPreviewConsent(page);
  await page.waitForLoadState("networkidle");
  const kept = () =>
    page.evaluate(() =>
      JSON.stringify([
        Object.entries(localStorage),
        Object.entries(sessionStorage),
        document.cookie,
      ]),
    );
  const before = await kept();
  const requests: string[] = [];
  const listen = (request: Request) => requests.push(request.url());
  page.on("request", listen);

  const button = send(page);
  await sendWith(page, () => button.click());
  await page.waitForTimeout(1_000); // a late request would show by now
  expect(requests).toEqual([]);
  expect(await kept()).toBe(before);

  // Next.js itself checks for the connection once it is gone.
  page.off("request", listen);
  // "Again" brings two other people, so it is pressed while still online.
  await button.click();
  await expect(bubble(page)).toHaveAttribute("data-sample", "draft");
  await context.setOffline(true);
  await sendWith(page, () => button.click());
});

test("Send waits until it can answer", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto("/");
  await expect(send(page)).toBeDisabled();
  await context.close();
});

for (const [width, height] of [
  [320, 640],
  [390, 844],
  [820, 1180],
  [1024, 600],
  [1440, 900],
] as const)
  test(`the people never cover the legal line (${width} x ${height})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    for (const { path } of Object.values(HOME)) {
      await page.goto(path);
      const boxOf = (part: string) =>
        page.locator(`#hero [data-part=${part}]`).boundingBox();
      const words = await boxOf("base");
      for (const part of ["who-l", "who-r"]) {
        const who = await boxOf(part);
        if (!words || !who) throw new Error(`No box for ${part}`);
        const isApart =
          who.y >= words.y + words.height - 1 ||
          who.x >= words.x + words.width - 1 ||
          who.x + who.width <= words.x + 1;
        expect(isApart, part).toBe(true);
      }
    }
  });

test.describe("on a phone", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test("a tap sends the sample", async ({ page }) => {
    await page.goto("/");
    await dismissPreviewConsent(page);
    const button = send(page);
    await sendWith(page, () => button.tap());
    const box = await button.boundingBox();
    expect(box?.height).toBeGreaterThanOrEqual(44);
  });
});

test("reduced motion rests the page on finished pictures", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(send(page)).toHaveCSS("transition-duration", "0s");
  // The demo shows the end of a step and waits for a press.
  const steps = page.locator("#how button[aria-current]");
  await expect(steps).toHaveCount(1);
  await expect(page.locator("[data-part=stage]")).toContainText(
    "Quiet. Just me and my coffee.",
  );
  expect(
    await page.evaluate(
      () =>
        document
          .getAnimations()
          .filter((animation) => animation.playState === "running").length,
    ),
  ).toBe(0);
});

test("the demo plays, stops and switches to Autopilot", async ({ page }) => {
  await page.goto("/");
  await dismissPreviewConsent(page);
  const how = page.locator("#how");
  const stage = how.locator("[data-part=stage]");
  await stage.scrollIntoViewIfNeeded();
  await how.getByRole("button", { name: /^You both agree/ }).click();
  await expect(stage).toContainText("Date confirmed", { timeout: 15_000 });

  await how.getByRole("button", { name: "Pause the demo" }).click();
  await expect(
    how.getByRole("button", { name: "Play the demo" }),
  ).toBeVisible();

  await how.getByRole("button", { name: "Autopilot", exact: true }).click();
  await expect(
    how.getByText(/Autopilot is off until you turn it on/),
  ).toBeVisible();
  // What is made up is said in both modes.
  await expect(how.getByText(/the chats are made up/)).toBeVisible();
});

test("a pause holds everything in the demo", async ({ page }) => {
  await page.goto("/");
  await dismissPreviewConsent(page);
  const how = page.locator("#how");
  const stage = how.locator("[data-part=stage]");
  await stage.scrollIntoViewIfNeeded();
  await how.getByRole("button", { name: /^YOVLO drafts/ }).click();
  await expect(stage).toContainText("Draft, not sent");
  await how.getByRole("button", { name: "Pause the demo" }).click();
  await expect(
    how.getByRole("button", { name: "Play the demo" }),
  ).toBeVisible();
  const moving = () =>
    stage.evaluate(
      (el) =>
        [el, el.nextElementSibling]
          .flatMap((part) => part?.getAnimations({ subtree: true }) ?? [])
          .filter(({ playState }) => playState === "running").length,
    );
  await expect.poll(moving).toBe(0);
  const held = await stage.innerText();
  await page.waitForTimeout(3_000); // longer than any frame it could be in
  expect(await stage.innerText()).toBe(held);
  await how.getByRole("button", { name: "Play the demo" }).click();
  await expect(stage).not.toContainText("Draft, not sent", { timeout: 15_000 });
});

test("a phone at rest shows the date that was set", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await dismissPreviewConsent(page);
  const how = page.locator("#how");
  const stage = how.locator("[data-part=stage]");
  await how.getByRole("button", { name: /^You both agree/ }).click();
  await expect(async () => {
    const window = await stage.boundingBox();
    const date = await stage.locator("[data-at=confirm]").boundingBox();
    if (!window || !date) throw new Error("No date in the demo");
    expect(date.x).toBeGreaterThanOrEqual(window.x);
    expect(date.x + date.width).toBeLessThanOrEqual(window.x + window.width);
    expect(date.y + date.height).toBeLessThanOrEqual(window.y + window.height);
  }).toPass({ timeout: 5_000 });
});

test("Arabic draws its big numbers as 0-9", async ({ page }) => {
  await page.goto("/ar");
  await expect(page.locator("#safety p svg use")).toHaveAttribute(
    "href",
    /words-en\.svg#/,
  );
});

test("an accent changes only when it is picked", async ({ page }) => {
  await page.goto("/");
  await dismissPreviewConsent(page);
  const voice = page.locator("#voice");
  const irish = voice.getByRole("button", { name: "Irish" });
  await expect(voice.getByRole("button", { name: "American" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await irish.click();
  await expect(irish).toHaveAttribute("aria-pressed", "true");
  await expect(voice.getByText("Will we go for a coffee")).toBeVisible();
});
