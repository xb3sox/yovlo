# Simpler YOVLO

Status: **waiting for the owner's approval**. No product code has changed. Builds on [`audit.md`](../redesign/audit.md) and [`swot.md`](../redesign/swot.md).

**Goal:** a new user sends a good first reply fast, without help. **Story, everywhere:** "You press send."
**Metric:** first YOVLO draft sent (`asis` or `edited`) within 7 days, by at least 30% of testers who finish first run with usage stats on.

How it was checked: tester build 0.4.0 (made from `466e075b`), offline, sample data, 380 px English and 320 px in three languages, plus the source. **Not tested:** sign-in, real sending, live Tinder, keyboard only, screen reader.

## Problems, by impact

| #   | Problem                                                                                                                                                                                                                             | Evidence                                                             | Impact | Effort |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | ------ | ------ |
| 1   | First run can end with no working AI and no warning. It then opens Tinder's swipe page, not a chat. The 20 free drafts are first offered inside a chat, after a failed draft                                                        | `first-run.tsx` `next`, `shared.tsx` `openAfterFirstRun`, `AiNotice` | High   | M      |
| 2   | One first-run step mixes Tinder, profile import and AI setup: 14 controls, 26 with "Add an AI" open                                                                                                                                 | `first-run.tsx` `Connect`                                            | High   | M      |
| 3   | The funnel can't see where people stop: usage stats are asked on step 4, and events before that are dropped (rightly). Nothing records "AI ready" or "draft failed"                                                                 | `first-run.tsx`, `posthog/index.ts` `track`                          | High   | S      |
| 4   | "Who needs me" is spread over three screens. A waiting chat is on Today and in Chats; a new match is on Today and in Matches, never in Chats, and Today says "Reply to" someone who wrote nothing. Matches and Insights have no tab | `today.tsx`, `journey.ts`, `learn.ts` `RANK`                         | High   | M      |
| 5   | 18 settings sections in 4 tabs, 117 controls (147 where Autopilot is offered). Who you want, Your type, Explore, Super Likes and the swipe limit only serve auto-swipe, but Copilot users see the first two                         | `settings.tsx`; `engine.ts` is their only reader                     | High   | M      |
| 6   | Four notices can stack above any screen, and Today adds two                                                                                                                                                                         | `app.tsx`, `today.tsx`                                               | Med    | S      |
| 7   | Wrong words at the worst time: "Copilot is running" with no AI; "Press Test" where there is no Test; an old error stays after a good draft; Explore says "Auto-swipe works there too" where it is blocked                           | Seen in the build                                                    | Med    | S      |
| 8   | Copy: 22 Arabic lines use Gulf dialect among formal ones, two assume the match is a woman (`ask.why.*`). Spanish says "Autopilot" in the panel and "Piloto automático" in the store                                                 | `ar/extension.json`, `STORE.md`. A native reader decides             | Med    | S      |
| 9   | "You press send" is only on the home page. The store text opens with features; `/welcome` sends people to Settings to pick a mode they already picked                                                                               | `STORE.md`, `marketing.json` `welcome`                               | Med    | S      |
| 10  | Few reasons to return: the toolbar count skips chats not yet opened in Tinder, and a past date only offers "Open chat"                                                                                                              | `badge.ts`, `dates.tsx`                                              | Med    | S      |
| 11  | The options page repeats the account under a template menu (329 lines)                                                                                                                                                              | `header.tsx`, `user-navigation.tsx`                                  | Low    | S      |

**Fine today:** no sideways scroll and 0 axe problems in 15 views at 320 px; local-first data, consent, region limits, kill switches, prices. Open elsewhere: the Plus draft cap ([`unit-economics.md`](../unit-economics.md)), backups, alerts and staging (Launch milestone).

## Features and settings

| What                                                          | Call         | Why, and what happens to saved data                                                                     |
| ------------------------------------------------------------- | ------------ | ------------------------------------------------------------------------------------------------------- |
| Drafts, notes, scam flags, Pause, delivery check, unsent text | **Keep**     | The product and its safety. No change to data                                                           |
| Plan a date, confirm, upcoming and past                       | **Keep**     | North star. Past dates gain "Did you meet?" (stays on the device)                                       |
| Today + Chats + Matches                                       | **Merge**    | One list answers "who needs me". Views only; nothing stored                                             |
| Insights, Coach                                               | **Merge**    | One "This week" line and one tip under Dates                                                            |
| Tone, options, Not like me                                    | **Keep**     | Order stays as in `DESIGN.md`                                                                           |
| Ask number, Snapchat, Instagram                               | **Merge**    | One button for the best next step; the others under "More"                                              |
| Goal, deal-breakers, chat style, profile                      | **Merge**    | One section, "Your drafts". All four shape drafts. Values stay                                          |
| Mode choice in first run                                      | **Cut**      | Copilot is already the default                                                                          |
| Profile import in first run                                   | **Merge**    | Offered after the first sent reply                                                                      |
| Autopilot messages, per-action levels, who gets them          | **Advanced** | Decision A. Values stay; the running mode still shows on the first screen                               |
| Own keys, Ollama, AI order                                    | **Advanced** | For experts. Keys and order stay                                                                        |
| Auto-swipe, Who you want, Your type, Super Likes, swipe limit | **Cut**      | Decision A. `swipe` goes to off with one notice. Old values stay in the export for one release, then go |
| Explore, Boost tip, First impression                          | **Cut**      | About swiping, not replies. Same data rule                                                              |
| Sites (one site today)                                        | **Hide**     | Until a second site ships                                                                               |
| Cloud, Sync and usage switches, export, delete all, report    | **Keep**     | Trust. Three separate switches                                                                          |

## Screens

**Now:** Today, Chats, Dates, Matches, Insights, Chat, Plan, Settings × 4. **After:** Chats (first), Dates, Chat, Plan, Settings, Advanced.

```
FIRST RUN 3 of 3            CHATS (first screen)
+--------------------------+ +--------------------------+
| Who writes your drafts?  | | YOVLO      [Pause]  [⚙]  |
|                          | | (one notice at most)     |
| (•) YOVLO Cloud          | | NEXT                     |
|     20 free, no card.    | | +----------------------+ |
|     Needs an account.    | | | Noa · 2 h            | |
|     Chat text goes to    | | | "Lots of coffee, you?"| |
|     our server to write. | | | [ Write a reply ]    | |
| ( ) This computer        | | +----------------------+ |
|     No account. Private. | | Needs you 3              |
| Use my own AI (Advanced) | | Sam      new match       |
|                          | | Lina     draft ready     |
| [ Sign in and continue ] | | Everyone else 12       > |
| Skip for now             | | [ Chats ]     [ Dates ]  |
+--------------------------+ +--------------------------+

CHAT                        SETTINGS
+--------------------------+ +--------------------------+
| < Noa                    | | Account      Free, 14 left|
|  "Lots of coffee, you?"  | | AI           YOVLO Cloud >|
|                          | | Your drafts  style, goal >|
| ✎ Draft, not sent        | | Privacy and data        > |
|  [Same. Best spot near…] | | Language and look       > |
| [        Send          ] | | Help, report a problem  > |
|  Write another · Not me  | |                          |
|  2 other options         | | Advanced                 |
| Good moment: Ask out     | |                          |
+--------------------------+ +--------------------------+
```

- **First run:** 1) language, 18+, Tinder risk; 2) what YOVLO reads, with a separate optional usage switch; 3) who writes drafts. Then the chat that waits longest opens with a draft.
- **Tinder closed or signed out:** "Open Tinder" replaces the first card. **No chats yet:** "No one is waiting. New chats show up here." **Chat not loaded:** "Open in Tinder" first, then the draft writes itself.
- **One notice at a time:** message about to go out (Cancel) → delivery not sure → paused by Tinder or by us → region. The next one shows when the first is solved. Scam flags stay in the chat.
- **Plus** shows only when the free drafts are used up and only while on sale.

| Path to the first sent draft (Tinder open, chat loaded) | Now                | Target            |
| ------------------------------------------------------- | ------------------ | ----------------- |
| YOVLO Cloud, new account                                | 10 taps + web form | 6 taps + web form |
| AI already in the browser                               | 7 taps             | 5 taps            |
| Decisions in first run                                  | 7                  | 3                 |
| Controls in first run                                   | 27                 | 12 or fewer       |
| Settings controls before Advanced                       | 117                | 35 or fewer       |

"Now": 7 taps were measured up to the sign-in link; the rest is read from code. A closed Tinder or an unloaded chat adds one tap each, before and after. Targets are measured again with the same script.

## Decisions for the owner

| Decision                                                                | Recommendation                                                                                                                                                                                                                                |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A. Autopilot and auto-swipe**                                         | **Cut auto-swipe. Move Autopilot messages to Advanced**, free and off by default. Swiping helps no reply or date, brings no revenue and carries the most Tinder risk. Changes the store text, FAQ, safety page, one blog post, `DECISIONS.md` |
| **B. Default AI**                                                       | **YOVLO Cloud free drafts**, "This computer" beside it. Cloud works on every computer for about $0.007 per account (typical). It stays off until its own clear tap                                                                            |
| **C. Organizations and `apps/mobile`**                                  | **Hide organizations** in the dashboard, keep the tables. **Leave `apps/mobile` alone** here: no user sees it, and removing it touches billing, CI and dependencies                                                                           |
| **D. Two tabs instead of three.** `DESIGN.md` fixes Today, Chats, Dates | **Two: Chats and Dates.** One place for "who needs me". If no: keep three tabs, move new matches into Chats; the other steps still work                                                                                                       |

## Build steps

Every step: tests for new logic, en/es/ar, light and dark, 320 px, 0 axe problems, before and after pictures (`capture.cjs`), docs updated, one local commit. **Ask first** marks anything near auth, billing, database, permissions or dependencies.

| #   | Step                    | Done when                                                                                                                                                                                                                                                       |
| --- | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0   | Wrong words (problem 7) | A test fails before and passes after, for each                                                                                                                                                                                                                  |
| 1   | Navigation              | Two tabs, one notice; every old screen's action is reachable or listed as cut; `DESIGN.md` Canvas updated                                                                                                                                                       |
| 2   | First run               | 3 steps end on a draft or a clear next step; Cloud needs its own tap; new step names in `ONBOARDING_STEPS`; "AI ready" and "draft failed" events carry fixed labels only; `METRICS.md` queries match. Uses today's sign-in link; any auth change: **ask first** |
| 3   | Inbox                   | New matches in Chats say "Say hi"; toolbar count equals "Needs you"                                                                                                                                                                                             |
| 4   | Reply                   | One main button; typed words never lost (`unsent.smoke` passes)                                                                                                                                                                                                 |
| 5   | Dates                   | "Did you meet?" on past dates; "This week" line; nothing new leaves the device                                                                                                                                                                                  |
| 6   | Settings                | 6 rows + Advanced; upgrade test from 0.4.0 data; running Autopilot always shows with Pause; texts that name old paths updated (privacy policy, dashboard, `STORE.md`, `support.md`)                                                                             |
| 7   | Website and dashboard   | Same story on home, `/welcome`, store text; organizations hidden; panel samples match the panel                                                                                                                                                                 |
| 8   | Approved removals       | Auto-swipe off for everyone who had it, with one notice; code and texts gone; export still has old values. Legal text changes: **ask first**                                                                                                                    |

**Finish:** journey e2e in three languages, all `CONSTRAINTS.md` checks, taps measured again, fresh review, Arabic read by a native reader (#362).

**Rollback:** each step is one commit to revert. Stored keys are never renamed or deleted before step 8, so 0.4.0 can still read them.
