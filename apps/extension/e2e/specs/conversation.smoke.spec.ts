import { expect } from "@playwright/test";
import { createServer } from "node:http";

import ar from "../../../../packages/i18n/src/translations/ar/extension.json" with { type: "json" };
import en from "../../../../packages/i18n/src/translations/en/extension.json" with { type: "json" };
import { test } from "../fixtures/extension";
import { expectNoA11yViolations, watchErrors } from "../helpers/a11y";
import { savePanelOnly } from "../helpers/region";
import { letTimePass, openTinder } from "../helpers/tinder";

import type { Page } from "@playwright/test";
import type { AddressInfo } from "node:net";

/** One whole conversation, from install to a date both said yes to. */

const LEA = "614d3af97781dd0100876a90697fd15741aac4855a9ce68f";

interface Turn {
  theirs: string;
  /** What this message tells about them. */
  fact: string;
  quote: string;
  reply: string;
  why: string;
}

const STORIES = {
  en: {
    copy: en,
    turns: [
      {
        theirs: "Hey! I just moved here, still finding my way",
        fact: "New in town",
        quote: "I just moved here",
        reply:
          "Welcome! Getting lost is the best part. What have you found so far?",
        why: "They just moved here",
      },
      {
        theirs: "Haha one good bakery. I love coffee though, any tips?",
        fact: "Loves coffee",
        quote: "I love coffee",
        reply: "There's a tiny roastery by the river, dangerous after noon",
        why: "They asked for coffee tips",
      },
      {
        theirs: "Sold. I'm free on Saturday so I might go",
        fact: "Free Saturday",
        quote: "I'm free on Saturday",
        reply: "Saturday mornings are its best hour, the bread is still warm",
        why: "They're free on Saturday",
      },
    ],
    invite: "Coffee at that roastery on Saturday?",
    yes: "Yes, sounds good!",
  },
  ar: {
    copy: ar,
    turns: [
      {
        theirs: "هلا! توني نقلت هنا ولسا أكتشف",
        fact: "انتقال حديث للمدينة",
        quote: "توني نقلت هنا",
        reply: "نورتي! الضياع أحلى جزء، وش لقيتي للحين؟",
        why: "انتقال جديد للمدينة",
      },
      {
        theirs: "ههههه مخبز واحد حلو. بس أحب القهوة، عندك اقتراح؟",
        fact: "حب القهوة",
        quote: "أحب القهوة",
        reply: "فيه محمصة صغيرة جنب النهر، خطيرة بعد الظهر",
        why: "سؤال عن اقتراح للقهوة",
      },
      {
        theirs: "اقتنعت. أنا فاضية يوم السبت يمكن أروح",
        fact: "وقت فراغ يوم السبت",
        quote: "فاضية يوم السبت",
        reply: "صباح السبت أحلى وقت، الخبز يكون لسا حار",
        why: "وقت فراغ يوم السبت",
      },
    ],
    invite: "قهوة في المحمصة يوم السبت؟",
    yes: "إيه تمام، يناسبني",
  },
} as const;

/** An AI on this computer that follows the talk, and invents one thing. */
const localAi = async (turns: readonly Turn[], invite: string) => {
  const answer = (request: string) => {
    const known = turns.filter((t) => request.includes(t.theirs));
    const last = known.at(-1);
    if (request.includes("memory notes"))
      return JSON.stringify({
        summary: known.map((t) => t.fact).join(". "),
        facts: [
          { text: "Has a dog", quote: "my dog is the best" },
          ...known.map((t) => ({ text: t.fact, quote: t.quote })),
        ],
        vibe: "",
        dateIdeas: [],
        redFlags: [],
      });
    if (request.includes("suggests meeting") || !last) return invite;
    const reason = { from: last.quote, why: last.why };
    return JSON.stringify(
      request.includes("THREE different versions")
        ? { meaning: "", options: [last.reply], ...reason }
        : { message: last.reply, ...reason },
    );
  };
  const server = createServer(async (request, response) => {
    let body = "";
    for await (const part of request) body += String(part);
    response.setHeader("access-control-allow-origin", "*");
    response.setHeader("access-control-allow-headers", "*");
    response.setHeader("content-type", "application/json");
    if (request.url?.endsWith("/api/tags"))
      return response.end(
        JSON.stringify({ models: [{ name: "llama3.2:latest" }] }),
      );
    return response.end(JSON.stringify({ message: { content: answer(body) } }));
  });
  await new Promise<void>((done) => server.listen(0, "localhost", done));
  return {
    url: `http://localhost:${(server.address() as AddressInfo).port}`,
    close: () => server.close(),
  };
};

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

for (const [locale, story] of Object.entries(STORIES))
  test(`a whole conversation, to a confirmed date (${locale})`, async ({
    context,
    extensionId,
  }, info) => {
    test.setTimeout(180_000); // several turns, each read from the page
    const { copy, turns, invite, yes } = story;
    const ai = await localAi(turns, invite);
    const tinder = await openTinder(context, [
      { id: LEA, name: "Lea", said: turns[0].theirs },
    ]);
    const page = await context.newPage();
    const errors = watchErrors(page);
    await page.setViewportSize({ width: 380, height: 760 });
    await page.goto(`chrome-extension://${extensionId}/sidepanel.html`);
    await page.evaluate((data) => chrome.storage.local.set(data), {
      settings: { locale, ollamaModel: "llama3.2" },
      uiLocale: locale,
    });
    await savePanelOnly(page, { ollamaUrl: ai.url });
    await page.reload();
    await page.getByRole("checkbox", { name: copy.onb.adult }).click();
    await button(page, copy.onb.start).click();
    await button(page, copy.disclosure.accept).click();
    await button(page, copy.onb.ai.skip).click();
    await page.locator(`[data-match="${LEA}"]`).click({ timeout: 20_000 });

    const box = page.getByRole("textbox", { name: copy.chat.suggested });
    const sent: string[] = [];
    for (const [i, turn] of turns.entries()) {
      if (i) {
        await tinder.reply(LEA, turn.theirs);
        await letTimePass(page, 11 * 60_000);
      }
      // The reply answers this message, and says what it is built on.
      await expect(box).toHaveValue(turn.reply, { timeout: 40_000 });
      await expect(page.getByText(turn.why, { exact: true })).toBeVisible();
      // YOVLO picked up what they just told, and nothing nobody said.
      // Notes are written less often as a chat grows: the last comes below.
      if (i < 2)
        await expect(button(page, turn.fact)).toBeVisible({ timeout: 40_000 });
      await expect(page.getByText("Has a dog")).toHaveCount(0);
      // Settled first, then looked at: its colors hold on every reply.
      await expectNoA11yViolations(page, `turn ${i + 1} ${locale}`);
      await page.screenshot({
        path: info.outputPath(`${locale}-turn-${i + 1}.png`),
      });
      // Nothing leaves before Send.
      expect(await tinder.sentTo(LEA)).toEqual(sent);
      await button(page, copy.chat.send).click();
      sent.push(turn.reply);
      await expect
        .poll(() => tinder.sentTo(LEA), { timeout: 20_000 })
        .toEqual(sent);
    }
    await expectNoA11yViolations(page, `conversation ${locale}`);

    // Their free day is known: ask them out, they say yes, it is on Dates.
    await letTimePass(page, 11 * 60_000);
    for (const { fact } of turns)
      await expect(button(page, fact)).toBeVisible({ timeout: 40_000 });
    await button(page, copy.chat.writeMore).click({ timeout: 20_000 });
    await button(page, copy.chat.ask).click();
    await page.getByRole("menuitem", { name: copy.chat.askOut }).click();
    await button(page, copy.plan.write).click();
    await expect(button(page, copy.chat.sendInvite)).toBeEnabled({
      timeout: 20_000,
    });
    expect(await tinder.sentTo(LEA)).toEqual(sent);
    await button(page, copy.chat.sendInvite).click();
    await expect
      .poll(() => tinder.sentTo(LEA), { timeout: 20_000 })
      .toEqual([...sent, invite]);
    await tinder.reply(LEA, yes);
    await button(page, copy.chat.confirm).click({ timeout: 20_000 });
    await button(page, copy.common.back).click();
    await button(page, copy.tab.dates).click();
    await expect(
      page.getByText(copy.date.confirmed, { exact: true }).first(),
    ).toBeVisible();
    await page.screenshot({ path: info.outputPath(`${locale}-date.png`) });
    ai.close();
    expect(errors).toEqual([]);
  });
