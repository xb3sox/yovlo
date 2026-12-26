# Simpler YOVLO

Status: **approved, building** (branch `feat/simpler-yovlo`, one commit per step). The approved look and the short text rules are in [`BRAND.md`](../BRAND.md). Builds on [`audit.md`](../redesign/audit.md) and [`swot.md`](../redesign/swot.md).

**Goal:** a new user sends a good first reply fast, without help. **Story, everywhere:** "You press send."
**Metric:** first YOVLO draft sent (`asis` or `edited`) within 7 days by 30% of testers who finish first run (today's beta exit bar). A second rate also counts people who quit setup.

**Checked:** tester build 0.4.0 (`466e075b`), offline, sample data, 380 px English and 320 px in three languages, plus the source. **Not tested:** sign-in, real sending, live Tinder, keyboard only, screen reader.

## Problems, by impact

| #   | Problem                                                                                                                                                                                                                                                                        | Evidence                                                     | Impact | Effort |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------ | ------ | ------ |
| 1   | First run can end with no working AI and no warning, and ends on Tinder, not on a chat to answer. It never mentions the 20 free drafts                                                                                                                                         | `first-run.tsx`, `shared.tsx` `openAfterFirstRun`            | High   | M      |
| 2   | One first-run step mixes Tinder, profile import and AI setup: 14 controls, 26 with "Add an AI" open                                                                                                                                                                            | `first-run.tsx` `Connect`                                    | High   | M      |
| 3   | We can't see where people stop. Usage stats are asked on step 4 and earlier events are dropped (rightly). No event for "AI ready" or "draft failed", no app version                                                                                                            | `first-run.tsx`, `telemetry.ts`                              | High   | S      |
| 4   | "Who needs me" is spread over three screens. A new match is on Today and in Matches, never in Chats, and Today says "Reply to" someone who wrote nothing. Matches and Insights have no tab                                                                                     | `today.tsx`, `journey.ts`, `learn.ts`                        | High   | M      |
| 5   | 18 settings sections in 4 tabs, 117 controls (147 where Autopilot is offered). Several only serve swiping                                                                                                                                                                      | `settings.tsx`, `engine.ts`, `hubs.ts`                       | High   | M      |
| 6   | After 20 free drafts, with Plus not on sale, the only advice is "Add your own AI". A typical user gets there in about 4 days                                                                                                                                                   | `ai-notice.tsx`, [`unit-economics.md`](../unit-economics.md) | High   | S      |
| 7   | Up to four notices stack above any screen; Today adds two                                                                                                                                                                                                                      | `app.tsx`, `today.tsx`                                       | Med    | S      |
| 8   | Wrong words: "Copilot is running" with no AI; "Press Test" where there is no Test; an old error stays after a good draft; Explore says "Auto-swipe works there too" where it is blocked                                                                                        | Seen in the build                                            | Med    | S      |
| 9   | Copy: 22 Arabic lines mix dialect with formal Arabic, two assume the match is a woman; Spanish says "Autopilot" here, "Piloto automático" in the store. "You press send" is only on the home page, and `/welcome` sends people to Settings for a choice first run already asks | `extension.json`, `marketing.json`, `STORE.md`               | Med    | S      |
| 10  | Few reasons to return: the toolbar count skips chats not opened yet; a past date only offers "Open chat"                                                                                                                                                                       | `badge.ts`, `dates.tsx`                                      | Med    | S      |

**Also:** the options page repeats the account under a template menu (329 lines, cut in step 6). **Fine today:** no sideways scroll and 0 axe problems in 15 views at 320 px; consent, region limits, kill switches, prices.

## Features and settings

| What                                                                                                       | Call         | Why, and what happens to saved data                                                                                      |
| ---------------------------------------------------------------------------------------------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------ |
| Drafts, tone, options, notes, unsent text, delivery check, photo check, search                             | **Keep**     | The product. Reply order stays as in `DESIGN.md`                                                                         |
| Scam flags, Pause, Report a restriction, export, delete all; Cloud, Sync and usage switches; tester survey | **Keep**     | Trust. Three separate switches. The survey moves to the end of Chats                                                     |
| Plan a date, confirm, upcoming, past                                                                       | **Keep**     | North star. Past dates gain "Did you meet?", stored on the device only and never synced                                  |
| Today, Chats, Matches, chat filters                                                                        | **Merge**    | One grouped list. Views only                                                                                             |
| Insights, Coach, Recent activity                                                                           | **Merge**    | "This week" under Dates, opens the list of what was sent                                                                 |
| Ask number, Snapchat, Instagram                                                                            | **Merge**    | One button for the best next step, the rest under "More"                                                                 |
| Goal, deal-breakers, chat style, profile and its import                                                    | **Merge**    | "Your drafts": all shape drafts. Import is offered after the first sent reply                                            |
| Mode choice in first run                                                                                   | **Cut**      | Copilot is already the default                                                                                           |
| Autopilot messages, levels per action, who gets them; own keys, Ollama, AI order                           | **Advanced** | Decisions A and B. Values stay                                                                                           |
| Auto-swipe, Who you want, Your type, Super Likes, swipe limit, Explore, Boost tip, First impression        | **Cut**      | Decision A. About swiping or the time before a match. First impression does write an opener, but often at Tinder's price |
| Sites                                                                                                      | **Hide**     | Until a second site ships; the switcher already hides itself                                                             |

## Screens

**Now:** Today, Chats, Dates, Matches, Insights, Chat, Plan, Settings × 4. **After:** Chats (first), Dates, Chat, Plan, Settings, Advanced.

```
FIRST RUN 3 of 3              CHATS (first screen)
+---------------------------+ +---------------------------+
| Who writes your drafts?   | | YOVLO   [Pause] [Settings]|
|                           | | (one notice at most)      |
| [ This computer         ] | | NEXT                      |
|   Free. No account.       | | | Noa                   | |
|   Stays on this computer. | | | "Lots of coffee, you?"| |
|                           | | | [   Write a reply   ] | |
| [ YOVLO Cloud           ] | | Possible scam 1           |
|   20 free drafts, no card.| | Needs you 3               |
|   Needs an account.       | |   Sam    new match        |
|                           | |   Lina   draft ready      |
| Use my own AI (Advanced)  | | Everyone else 12        > |
| Skip, I'll write myself   | | [ Chats ]      [ Dates ]  |
+---------------------------+ +---------------------------+

AFTER SIGN-IN (Cloud only)    CHAT
+---------------------------+ +---------------------------+
| Turn on YOVLO Cloud?      | | < Noa               More  |
| To write a draft it gets  | |  "Lots of coffee, you?"   |
| names, chats, profiles    | |                           |
| (yours too), notes, plans,| | Just you (tone)           |
| your handles and style.   | | Draft, not sent           |
| We don't store them.      | |  [Same. Best spot near..] |
|                           | |  [         Send         ] |
| [        Turn on        ] | |  Write another, Not like me|
| Not now                   | |  2 other options          |
+---------------------------+ +---------------------------+
```

- **First run:** 1) language, 18+, Tinder risk; 2) what YOVLO reads, plus a separate usage switch, off; 3) who writes drafts. Nothing is pre-selected. It ends on Chats, where "Write a reply" is the main button. Free drafts are always asked for by a tap, as our privacy policy promises.
- **Settings:** Account, AI, Your drafts, Privacy and data, Language and look, Help; then one "Advanced" link. **Chats:** Possible scam sits above "Needs you" and is never "Next".
- **One notice at a time:** message about to go out (Cancel) → delivery not sure → paused by Tinder or by us → region → AI problem. The next shows when the first is solved.

| State                                        | What people see                                                        |
| -------------------------------------------- | ---------------------------------------------------------------------- |
| Tinder closed or signed out                  | "Open Tinder" is the main button                                       |
| No chats yet                                 | "No one is waiting. New chats show up here."                           |
| Chat not read yet                            | "Open in Tinder", then "Write a reply"                                 |
| Browser AI checking, downloading, missing    | Wait line, progress, or the option is hidden                           |
| Offline, or a draft failed                   | What happened and "Try again"; typed words stay                        |
| Waiting for sign-in or the email link        | "Finish in the other tab", "I'm back", and "This computer" if it works |
| Skipped, or Cloud not turned on              | The text box works; one line offers an AI                              |
| Free drafts used up, payment due, plan ended | "This computer" if it works, then own AI; Plus only while on sale      |

| Path to the first sent draft (Tinder open, chat already read)          | Before  | Target      | Now    |
| ---------------------------------------------------------------------- | ------- | ----------- | ------ |
| Browser AI ready                                                       | 7 taps  | 6 taps      | 6 taps |
| YOVLO Cloud, new account (plus web form, and an inbox link with email) | 10 taps | 7 taps      | 7 taps |
| Decisions in first run (Cloud adds one)                                | 7       | 5           | 5      |
| Settings controls before Advanced                                      | 117     | 35 or fewer | 57     |

A new install has read no chats yet, so add one tap ("Open in Tinder") to every number. The browser AI path is walked by `journey.smoke.spec.ts`; the Cloud path is counted from code, because it needs a real sign-in. The two Settings numbers were counted in different ways, so read them as "about half". **Settings missed its target:** each choice in a list counts as one, and 27 of the 57 are on "Your drafts". Fewer would mean cutting goals, styles or ways to ask.

## Decisions for the owner

| Decision                                                          | Recommendation                                                                                                                                                                                                                                                                                                                                                                                                               |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A. Autopilot and auto-swipe**                                   | **Cut auto-swipe; move Autopilot messages to Advanced**, free and off by default. Swiping risks Tinder accounts and earns nothing. It may still lead to dates: check the opted-in numbers first. It goes off in step 0, before its status screen moves; the other way is to leave it running until step 8. Changes `PRODUCT.md`, `DECISIONS.md`, `STORE.md`, `COMPETITORS.md`, the terms, FAQ, safety page and one blog post |
| **B. Default AI**                                                 | **"This computer" first when the browser's AI is ready, YOVLO Cloud first when it isn't** (and in Arabic, where small models write poorly). Fewest taps, and no account needed where possible                                                                                                                                                                                                                                |
| **C. Organizations and `apps/mobile`**                            | **Hide organizations** in the dashboard, keep the tables. **Leave `apps/mobile` alone**: no user sees it, and removing it touches billing, CI and dependencies                                                                                                                                                                                                                                                               |
| **D. Two tabs, not three.** `DESIGN.md` fixes Today, Chats, Dates | **Two: Chats and Dates.** One place for "who needs me". If no: keep three, and move new matches into Chats                                                                                                                                                                                                                                                                                                                   |

## Build steps

Every step: tests for new logic, en/es/ar, light and dark, 320 px, keyboard, 0 axe problems, before and after pictures (`capture.cjs`), docs updated, one local commit. **Ask first:** auth, billing, database, permissions, dependencies, legal texts.

| #    | Step                      | Done when                                                                                                                                                                                                                                                      |
| ---- | ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Look | Done: new theme           | Grey page, white cards, soft shadows, colored people; contrast tests pass; short text rules in `BRAND.md`                                                                                                                                                      |
| 0    | Safe start (done)         | Each wrong text in problem 8 has a test that failed before. If A is yes: auto-swipe is off for everyone, with one notice; it leaves the Autopilot preset, so Autopilot users stay on Autopilot; learning from swipes and reading Tinder's search settings stop |
| 1    | Navigation (done)         | Two tabs, one notice. If anything runs by itself, Chats says so with Pause. Every old action is reachable or listed as cut. `DESIGN.md` updated                                                                                                                |
| 2    | First run (done)          | Every state above is built. Cloud needs its own "Turn on" with the full list. New events use fixed labels only and carry the app version; `METRICS.md` gets a 7-day query per person; `dpia.md` updated. Today's sign-in link stays                            |
| 3    | Inbox (done)              | New matches say "Say hi". The toolbar counts unread chats and matches only when first seen in the last 7 days, so old ones don't pile up                                                                                                                       |
| 4    | Reply (done)              | One main button; typed words are never lost (`unsent.smoke`)                                                                                                                                                                                                   |
| 5    | Dates (done)              | "Did you meet?" and "This week"; a test proves neither is synced                                                                                                                                                                                               |
| 6    | Settings (done)           | Six rows and Advanced. Upgrade test from 0.4.0 data. Texts that name old paths updated (privacy policy, dashboard, `STORE.md`, `support.md`)                                                                                                                   |
| 7    | Website, dashboard (done) | Same story on home, `/welcome` and store text; organizations hidden; samples match the panel; Arabic read by a native reader (#362)                                                                                                                            |
| 8    | Approved removals (done)  | Swipe code and texts gone. Its old data is in the export for one release, then erased; "Delete all" still clears those keys                                                                                                                                    |

**AI choice (owner, 2026-12-26):** setup shows only "This computer" and "YOVLO Cloud". Your own AI moves to Advanced and keeps working. Taking it away from new users once Plus is on sale is a later decision of its own.

**Finish:** journey e2e in three languages, all `CONSTRAINTS.md` checks (one known exception: Cloud AI cost at the draft limit is over budget today; it is a billing change of its own), taps measured again, one fresh review. **If it goes wrong:** stores can't roll back. Revert the step, raise the version, publish again; the kill switch stops automatic actions sooner. Step 0's swipe switch-off and step 8 are one-way.
