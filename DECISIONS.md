# Decisions

One entry per decision that would be expensive to reverse. Newest first.

## 2026-12-31 - The home page is a story in bubbles, with photos and drawn headlines

- **Status:** Accepted (owner), after a live prototype.
- **Decision:** The home page is one conversation: big speech bubbles, AI-made photos with hand-drawn ink on them, and one line that runs to a date. It may use a full peach hero (the message is not sent yet), scroll-linked CSS motion and headlines drawn from Thmanyah Serif Display as vector shapes. The rest of the site and the panel keep the rules of 2026-12-24.
- **Why:** the old page explained the product well and nobody would remember it.
- **Alternatives rejected:** loading the font (its licence forbids hosting it); stock photos; a motion library or scroll script (weight, and the browser does it).
- **Revisit when:** a headline changes and its shapes cannot be drawn again, or the largest picture takes longer than 2.5 s on a phone.

## 2026-12-31 - The AI decides what a reply is for before it writes it

- **Status:** Accepted (owner asked for replies that change the topic in time and read the mood).
- **Decision:** In the same call, before the reply, the AI names the topic, counts the user's messages on it, and picks one word: answer, change, comfort, space, sorry, cheer or bye (`lib/stage.ts`). The word steers the reply, shows as the next step in the chat's header, and drops an invitation YOVLO thought of when the moment needs something else.
- **Autopilot:** writes but never sends for comfort, space and sorry. A wrong word there hurts, so the user reads it first.
- **Invitations:** after one is written the chat goes on for six messages before the next. A lively chat used to get one on every turn.
- **Why:** nothing ever told the AI to leave a topic, and two rules told it to stay. Replies kept asking about the same thing.
- **Alternatives rejected:** word lists for moods and used-up topics. On 120 made-up chats they had not seen, they caught 9 of 44 moods and 12 of 33 used-up topics, and called 7 calm chats sad or angry ("rest in bread"). A second AI call to decide: slower, and free drafts would cost double.
- **Limits:** the thresholds (three messages, six messages) are first guesses. No study covers this for dating chats in Arabic; a native reader should check the wording.
- **Revisit when:** users change the topic by hand right after YOVLO did not, or the other way round.

## 2026-12-31 - Automatic likes like everyone, at the user's pace

- **Status:** Accepted (owner). Replaces "Automatic likes skip only for the user's own rules" (2026-12-29), the one like a minute of 2026-12-28, and "no learning" of 2026-12-27.
- **Who:** everyone Tinder shows. Deal-breakers, goals and scam words are for drafts and chats only. One skip stays: someone who says they are 13 to 17.
- **My type:** the user can pick it instead of Everyone. It counts what the profiles they swipe by hand say, in Tinder's own words (goal, lifestyle, interests), and passes only on a clear no: seen in at least 4 people, liked in fewer than one in five of them, and too rarely for the user's usual rate to be luck (5% for everything it learned together). Unsure is a like, and before 20 swipes everyone is.
- **Pace:** 1, 5 (the start) or 15 likes a minute; a pass takes its turn too. 15 takes the same extra yes as more than 25 a day. No random waits or other tricks to look human.
- **Privacy:** it learns only while My type is picked, and never from YOVLO's own likes. Counts only, on the device: no names, photos, looks or bios, nothing about faith, politics, origin, orientation or health. No AI, sync or usage stats read them (`taste.test.ts`). **Forget** clears them.
- **Upgrade:** likes that were on are switched off once, with a notice: that yes was to other rules.
- **Why:** the owner saw people skipped that they like, and one a minute is too slow. Both raise the account risk; the panel says so before it turns on.

## 2026-12-30 - Some chats are never automatic

- **Status:** Proposed, waits for the owner's merge. Adds one skip to "Automatic likes skip only for the user's own rules" below.
- **Decision:** nothing is drafted or sent by itself in a chat that asked to stop, or while the other person asks who is writing or brings bad news. Someone who says they are 13 to 17 is flagged for good, with no "Mark as safe", and automatic likes skip such a profile.
- **Why:** with replies on Auto the older rules let a message go out in each of these cases.
- **Limits:** word rules in English, Spanish and Arabic, so both misses and false alarms are possible. After a false age alarm the chat goes on in Tinder.

## 2026-12-29 - Automatic likes skip only for the user's own rules

- **Status:** Accepted (owner). Changes "Skips only" in "Automatic likes come back as their own switch" below.
- **Decision:** a skip needs one of the user's deal-breakers, a "Looking for" that clashes with a goal they picked, or a money scam (crypto, investment pitch, asking for money). The goal "Open to see" clashes with nothing. Handles, phone numbers and "pressure" words no longer skip. Skips are counted by rule and shown; who was skipped is not saved.
- **Why:** the owner saw people skipped that fit their preferences. The scam rules were written for chats, where a handle is a warning; in a bio it is normal. Chat scam flags stay as they were.

## 2026-12-28 - The user sets how many likes a day

- **Status:** Accepted (owner). Changes "At most 25 likes a day" below.
- **Decision:** any whole number, 25 to start. The first time it goes over 25 the panel says the risk grows and asks for a yes. Still one like a minute at most, so a day holds no more than 1,440. Skips a day: 75, or three times the likes when that is more.
- **Why:** the owner wants the number to be the user's. The pace, Pause, the kill switch and the region rule stay as they were.

## 2026-12-27 - Automatic likes come back as their own switch

- **Status:** Accepted (owner). Replaces "No auto-swipe" (2026-12-26).
- **Decision:** **Like for me** is one switch on the first screen, off for everyone until they turn it on there and accept the risk. It is in no mode: Autopilot never starts it. At most 25 likes a day and one a minute, only in a visible Tinder tab the user is not using. Pause, the kill switch and the region rule stop it too.
- **Skips only:** the user's deal-breakers, scam signs and a clashing "Looking for". No AI, no judging of looks, no learning, no reading of Tinder's search settings. Counts are saved, people are not.
- **Still gone:** Super Likes, Explore, Boost, First Impression, taste learning. An "auto" saved by an older version stays off.
- **Why:** the owner wants likes, replies and dates in one flow. The Tinder account risk is real, so the limits are low and fixed.

## 2026-12-26 - No auto-swipe

- **Status:** Replaced on 2026-12-27 (see above). Was accepted (owner), part of `docs/specs/redesign.md`. Replaces every mention of auto-swipe below.
- **Decision:** YOVLO never swipes. It is off for everyone, also for who had it on, who is told once. Learning from swipes and reading Tinder's search settings stop too.
- **Why:** it carries the most risk for the user's Tinder account and does not help with the first reply or the date.
- **To undo:** the choice is not kept, so everyone would have to turn it on again.

## 2026-12-24 - Only Copilot in the EU, EEA and UK

- **Status:** In force until counsel clears it (#183), #367. The owner lifts it with `YOVLO_AUTOMATION_EU_UK=on` (`docs/runbook.md`).
- **Decision:** Autopilot, auto-swipe and every other Auto action are not offered in the EU, EEA and UK, nor where the country is unknown. The server decides from the visitor's country, which it neither stores nor logs.
- **A yes holds for one hour:** a short network error stops nobody, and someone who travels in is stopped soon even if checks fail. A no applies at once. The hour is for someone who already has something on Auto, including another action they add. Turning on the first one, or Resume, waits for a new check.
- **Never cached:** one country's answer must not reach another. The price is one function call per check: every minute with something automatic or photo openers on, else every 15 minutes.

## 2026-12-20 - Name check: keep YOVLO

- **Status:** Checked by Claude on 2026-12-20, #193. Not legal advice: have a trademark attorney clear the name before filing.
- **Result: low risk.** USPTO: no YOVLO marks, live or dead; the nearest is YOVO (pending, class 9, cameras and baby monitors: hardware). WIPO Global Brand Database (fuzzy and phonetic): no YOVLO; near matches OVLO, UOVLO and YOXLO are in unrelated classes. Web, App Store and Product Hunt: no one uses "Yovlo"; Yowlo Inc. is a finance-education app. yovlo.com is a parked domain for sale (~$2,799); we hold yovlo.co.
- **Not checked:** EUIPO and TMview directly (covered only through WIPO), design or logo marks, TikTok, Crunchbase.
- **Handles:** @yovlo is taken on X (dormant) and Instagram (personal). Product Hunt @yovlo looks free. TikTok unknown. Use **@yovloapp** (or @getyovlo) everywhere for one consistent name.
- **Fallback name:** Yovra (no USPTO hits; yovra.co and yovra.app were free on 2026-12-20).

## 2026-12-16 - YOVLO Plus pricing

- **Status:** Accepted (owner, 2026-12-16), #185. Code, checkout and the deck change in follow-ups.
- **Decision:** YOVLO Plus costs **$9.99/month or $59.99/year** (yearly = 6 months' price, ~$5/month, "save 50%"). Keep the 7-day trial on monthly and 14-day on yearly (`PREMIUM_TRIAL_DAYS`), plus a no-card Cloud taste (below).
- **Why:** `marketing/COMPETITORS.md` (checked 2026-12-16): web monthly plans cluster at $5 to $13 (TextGlow $4.99, Auto Swiper $6/$9, Swiperino $9.99, YourMove $12.99); yearly at $36 to $80 (Auto Swiper Pro $59, YourMove $44.99, RIZZ $69.99, WingAI $79.99). Today's $19/$89 sits at the top of both, where only app-store weekly-plan anchors and Auto Swiper's top tier live. Plus is a convenience (no key, no setup) because Free is the full product with the user's own AI, so it should not price above tools that sell features. $9.99 matches the closest extension (Swiperino) and Auto Swiper Pro, which also auto-swipe and message; the yearly at $59.99 equals Auto Swiper Pro yearly and undercuts RIZZ and WingAI.
- **Free vs Plus per feature:**

  | Feature                                                 | Free (own AI)                        | Plus                                                                                                     |
  | ------------------------------------------------------- | ------------------------------------ | -------------------------------------------------------------------------------------------------------- |
  | Chats, drafts, Copilot, Today, Matches, Dates, Insights | Yes                                  | Yes                                                                                                      |
  | Autopilot (10 s cancel, Pause, ask-out waits for OK)    | Yes                                  | Yes                                                                                                      |
  | Auto-swipe, daily cap 25/50/100                         | Yes, same caps                       | Yes, same caps                                                                                           |
  | AI                                                      | Built-in, Ollama, LM Studio, own key | **YOVLO Cloud AI**, no key; 750 drafts per 30 days (`limits.ts`; cost check in `docs/unit-economics.md`) |
  | Sync, account, dashboard                                | Yes (opt-in)                         | Yes (opt-in)                                                                                             |

  Autopilot and auto-swipe stay free: caps and the `actions` gate are safety limits, not upsell levers, and charging for automation would make Plus look like paying for Tinder risk. The only paid value stays hosted AI, as `STORE.md` already says.

- **Free Cloud trial:** every signed-in account gets **20 Cloud drafts once, no card**, so people without a key see Cloud quality before checkout (Sparks gives 5, competitors mostly need a card). After that, the paywall offers the 7-day (monthly) or 14-day (yearly) card trial. Cloud stays off by default and per account (PRD).
- **Regional/PPP pricing:** **Yes, at launch: $4.99/month, $29.99/year** in the country list below (owner asked Claude to pick, 2026-12-16). en/es/ar target Spanish- and Arabic-speaking markets where $9.99 is a large share of income (e.g. Mexico, Colombia, Egypt, Morocco). Gulf states, US, EU and UK pay the full price. Use the billing provider's per-country prices, not public coupon codes (they leak).
- **PPP country list (ISO codes):** World Bank low, lower-middle and upper-middle income markets where Tinder runs and Stripe can charge. Latin America: AR, BO, BR, CO, DO, EC, GT, MX, PE, PY. Middle East and North Africa: DZ, EG, IQ, JO, LB, MA, TN. Europe and Central Asia: AL, AM, BA, GE, KZ, MD, MK, RS, TR, UA. Asia: BD, ID, IN, LK, MY, NP, PH, PK, TH, VN. Sub-Saharan Africa: GH, KE, NG, ZA. Excluded: sanctioned or unsupported markets (RU, BY, IR, CU, SY, KP, VE) and markets where Tinder is blocked (CN). The server picks the price from the visitor's country (Vercel's `x-vercel-ip-country`), never from the client; the pricing page only displays it: it shows no price until the region lookup answers, and full prices if the lookup fails (a regional visitor then pays less at checkout than the page showed, never more). A regional price id whose full-price id is unset is not sold: checkout refuses it, and no yearly saving is shown while only some intervals have a regional price. This trusts the header only because every request passes Vercel's edge, which sets it; behind any other host a client could send it, so revisit before hosting anywhere else. A VPN can still unlock it: a Radar `:card_country:` rule cannot tell a regional subscription from a full-price one and does not screen trial starts (Stripe: the first screened payment of a trial subscription is the first charge), so a card-country check in the subscription webhook is the follow-up if abuse shows up. Revisit with the pricing review below. Sources: World Bank income groups (datahelpdesk.worldbank.org), Tinder's own regional prices (evendeals.com/regional-pricing/social/tinder: TR, NG, EG, IN, PK, BR, AR, MX well below US).
- **Tax display:** Stripe Tax default tax behavior **Automatic** (owner, 2026-12-16): USD/CAD prices add tax on top ($9.99 + US sales tax), other currencies include it.
- **Alternatives rejected:** $12.99/month, $79.99/year, single global price, no PPP (matches YourMove monthly and WingAI yearly and keeps billing simple, but costs conversion in es/ar markets and sits above the extension competitors); keep $19/$89 (top of both clusters for a convenience add-on); weekly plans (impulse pricing, off-brand for "plain, warm, honest"); lifetime one-time like Botly (hosted AI has an ongoing cost).
- **Follow-ups (not done here):** per-country PPP prices in Stripe for the list above; prices in `packages/billing/shared/src/config/index.ts` and the provider price ids (`PREMIUM_PRICE_IDS`, mobile store products), the Cloud draft cap and free-draft counter on the server (`/api/yovlo`), `marketing/deck/OUTLINE.md` "Prices: TBD", `marketing/CHANNELS.md` CAC ceiling, `apps/extension/STORE.md`, pricing copy in `packages/i18n`.
- **Revisit when:** 100 paying users or 30 days after launch (trial-to-paid and Cloud cost per user known), or a competitor in the table changes price by 30% or more.

## 2026-12-16 - Payments and tax: Stripe + Stripe Tax vs a merchant of record

- **Status:** Accepted by the owner on 2026-12-16: Stripe + Stripe Tax, with the LLC as seller of record. Checkout tax changes are a follow-up. Refs #184.
- **Context:** YOVLO Plus (hosted AI drafts, monthly/yearly, 7-day trial) sells worldwide (en/es/ar: EU, UK, US, MENA, LatAm) from a US LLC formed with Stripe Atlas that already has a Stripe account. The web app's active billing provider is Stripe (`packages/billing/web/src/providers/index.ts`); Lemon Squeezy, Polar and Dodo providers exist in code, Paddle does not. The product automates and assists Tinder and warns users it may break Tinder's terms, so the providers' acceptable-use rules matter as much as fees.
- **Sources:** all pages below were read on 2026-12-16. Anything marked _unverified_ was not on those pages.

|                                             | Stripe + Stripe Tax                                                                                                                                                                                                                                                                                                                                                                                                       | Lemon Squeezy                                                                                                                              | Paddle                                                                                                                                                                                                    | Polar                                                                                                                                                                   |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Seller of record                            | The LLC                                                                                                                                                                                                                                                                                                                                                                                                                   | Lemon Squeezy                                                                                                                              | Paddle                                                                                                                                                                                                    | Polar                                                                                                                                                                   |
| Card fee                                    | 2.9% + $0.30 domestic; +1.5% international card; +1% if currency conversion [1]                                                                                                                                                                                                                                                                                                                                           | 5% + 50¢ [2]                                                                                                                               | 5% + 50¢ [3]                                                                                                                                                                                              | Starter 5% + 50¢ (free); Pro 3.8% + 40¢ ($20/mo); Growth 3.6% + 35¢ ($100/mo); Scale 3.4% + 30¢ ($400/mo) [4]                                                           |
| Extra fees                                  | Billing 0.7% of subscription volume [5]; Tax Basic 0.5% per transaction (no-code) or 50¢ (API) where registered, or Tax Complete from $90/mo on a 1-year contract [6]                                                                                                                                                                                                                                                     | +1.5% outside US; +1.5% PayPal; +0.5% subscriptions [7]                                                                                    | None listed on the pricing page; international or subscription surcharges _unverified_ [3]                                                                                                                | +1.5% cards issued outside the US; fees on the tax-inclusive total [4]                                                                                                  |
| Illustrative $10/mo, EU card, pre-tax       | ≈ $0.86 (+$0.10 with conversion), plus Tax Complete if chosen; whether Checkout counts as Tax "no-code" is _unverified_                                                                                                                                                                                                                                                                                                   | ≈ $1.20                                                                                                                                    | ≈ $1.00                                                                                                                                                                                                   | Starter ≈ $1.15; Pro ≈ $0.93 + $20/mo                                                                                                                                   |
| Tax handling                                | Calculates and collects in 100+ countries; monitors thresholds; Stripe registers and files itself in the US, Canada (federal simplified) and EU non-Union OSS, partners elsewhere (Tax Complete) [6]                                                                                                                                                                                                                      | Collects, files and remits as MoR "across all jurisdictions" [2]                                                                           | Tax and compliance included as MoR [3]; per-country list _unverified_                                                                                                                                     | Collects and remits sales tax/VAT as MoR [8]; per-country list _unverified_                                                                                             |
| Burden on the LLC                           | High: the LLC registers and files. EU non-Union OSS and UK VAT likely from the first B2C sale (no threshold for non-established digital sellers: general rule, _unverified_ here, confirm with an accountant); US states once Stripe flags nexus; MENA/LatAm digital-services VAT country by country (_unverified_). Tax Complete covers 2 registrations and 4 filings a year; extras cost more (amount _unverified_) [6] | Low: MoR files; the LLC reports payouts as income                                                                                          | Low (MoR)                                                                                                                                                                                                 | Low (MoR)                                                                                                                                                               |
| Payout to a US LLC                          | Standard payouts free; Instant Payouts 1.5% [1]                                                                                                                                                                                                                                                                                                                                                                           | Bank via Stripe free in the US; PayPal $0.50; twice a month [7][2]                                                                         | Pays out worldwide except sanctioned countries [9]; fees _unverified_                                                                                                                                     | Stripe payout fees passed on at cost [4]; amounts _unverified_                                                                                                          |
| Acceptable use for a Tinder automation tool | **Restricted, not prohibited:** "Online dating and matchmaking services" need extra due diligence [10]. Also prohibited: products that "facilitate infringement upon the trademark, patent, copyright, trade secrets, proprietary, or privacy rights of any third party" [10]. Risk: **medium** (review, possible hold)                                                                                                   | **Prohibited:** "Dating sites" and "Any products restricted by our payment processing partners" (links Stripe's list) [11]. Risk: **high** | **Prohibited:** "Adult and other age-restricted content and services, including … dating services/applications" and products that infringe "terms and conditions … of another party" [12]. Risk: **high** | **Prohibited:** "Services to circumvent the rules, paywalls or terms of other services"; "AI Content Generation tools (text …)" need closer review [13]. Risk: **high** |
| Code swap from today                        | None: provider wired; #166 (products/prices, keys, webhook) assumes Stripe                                                                                                                                                                                                                                                                                                                                                | Provider exists; new products, webhooks, price ids, tests; Stripe-only `refund.ts` has no equivalent                                       | No provider in code: build one                                                                                                                                                                            | Provider exists; same rework as Lemon Squeezy                                                                                                                           |

- **Recommendation:** Stripe + Stripe Tax, with the LLC as seller of record.
  1. It is the only option whose published rules don't prohibit the product outright. Lemon Squeezy and Paddle name dating products, and Polar names tools that get around other services' terms. Stripe puts dating in a due-diligence category. Account review is still a real risk: describe the product plainly (an AI assistant and automation extension for dating apps) when Stripe asks, rather than finding out at the first payout.
  2. It costs the least per transaction (≈ 8.6% vs 9 to 12% on a $10 EU sale) and needs no code swap, so #166 stays as written.
  3. The cost is compliance work, which the LLC carries. Budget for Tax Complete, or an accountant, from launch, because EU and UK VAT on digital services very likely applies from the first sale.
- **Alternatives rejected:** Lemon Squeezy, Paddle and Polar. Each is cheaper to run on tax, but its policy prohibits the product, so the account could be closed and payouts held. Stripe Managed Payments (Stripe's own MoR, 3.5% per transaction [1], works with Checkout and supports AI-as-a-service tax codes and US sellers [14]) is the closest fallback. It was not in this comparison, and whether its 3.5% is added to the standard card fee, and how it treats the dating restriction, are _unverified_.
- **Follow-up if accepted (separate agent PR with the `human` label, not done here):** in `packages/billing/web/src/providers/stripe/checkout.ts`, set `automatic_tax: { enabled: true }` and `tax_id_collection: { enabled: true }` on the session. Collect the billing address, and for existing customers set `customer_update` (address and name) as Stripe requires. Decide whether prices are tax-exclusive or tax-inclusive (`tax_behavior`). Set a product tax code under #166 (an AIaaS or SaaS personal-use code). Test-mode EU checkout must show VAT. Legal pages name the LLC as seller of record.
- **Revisit when:** Stripe declines or restricts the account (then evaluate Managed Payments first, the MoRs only after asking them in writing about the product); the registration and filing cost outgrows a merchant of record's extra fee; or the product drops Tinder automation.
- **Sources:**
  [1] https://stripe.com/payments/pricing ·
  [2] https://www.lemonsqueezy.com/pricing ·
  [3] https://www.paddle.com/pricing ·
  [4] https://polar.sh/docs/merchant-of-record/fees ·
  [5] https://stripe.com/pricing ·
  [6] https://stripe.com/tax/pricing ·
  [7] https://docs.lemonsqueezy.com/help/getting-started/fees ·
  [8] https://polar.sh/docs/merchant-of-record/introduction ·
  [9] https://www.paddle.com/help/start/intro-to-paddle/which-countries-are-supported-by-paddle ·
  [10] https://stripe.com/legal/restricted-businesses ·
  [11] https://docs.lemonsqueezy.com/help/getting-started/prohibited-products ·
  [12] https://www.paddle.com/help/start/intro-to-paddle/what-am-i-not-allowed-to-sell-on-paddle ·
  [13] https://polar.sh/legal/acceptable-use-policy (redirected from https://polar.sh/docs/merchant-of-record/acceptable-use) ·
  [14] https://docs.stripe.com/payments/managed-payments/eligibility

## 2026-11-30 - Web app runs its own unit tests

- **Decision:** `apps/web` adds `vitest` (workspace catalog version) as a dev dependency and a `test` script, using the shared `@workspace/vitest-config`.
- **Why:** #73 needs regression tests for robots.txt, the sitemap and the public nav links; web had no unit test runner.
- **Alternatives rejected:** Playwright e2e only (slow, needs a running server).
- **Revisit when:** web tests need a DOM (add jsdom and React Testing Library then).

## 2026-11-29 - Chrome and Edge only

- **Decision:** YOVLO ships for Chrome and Edge. The Firefox build, its `gecko` manifest block (with its data-collection declaration) and the Firefox publish step are removed; Edge publishes its own `build:edge` zip.
- **Why:** the launch targets Chrome and Edge (PRD), and a Firefox manifest declaring data collection the store listing doesn't disclose is a mismatch reviewers flag.
- **Alternatives rejected:** keeping Firefox "for later" (an untested build and disclosures to keep in sync).
- **Revisit when:** a Firefox listing is planned; MV3 side-panel support there is the first thing to check.

## 2026-11-29 - axe in the extension e2e, and an AA-safe orange

- **Decision:** `@axe-core/playwright` (dev dependency of `apps/extension`) checks every panel screen and first run for WCAG 2.2 AA in English and Arabic. `axe-core`, the engine inside it, is also a dev dependency of `apps/web`, for component tests (#390). To reach 0 violations, the light orange theme's `primary` moves from `#f14704` to a burnt orange (`oklch(0.505 0.18 44)`, about `#b23100`), `muted-foreground` and `success` get slightly darker. Primary pills use a lighter tint (10%), which still passes when stacked on a tinted card, and the primary button and badge hover at 90% in light mode (80% failed; dark mode keeps 80% so other palettes are unchanged). In dark mode, text on the orange is dark instead of near-white (3.5:1 before) and the dark orange is brighter (oklch L 0.72) so its 80% hover passes too. The panel specs scan light and dark.
- **Why:** CONSTRAINTS.md requires 0 axe violations. The old primary failed 4.5:1 for white text on it (3.5), for orange text on white (3.7) and on its own tints (2.8 to 3.3).
- **Alternatives rejected:** a second "text" token beside a bright fill color (more churn across components, and white text on the bright fill still fails); lowering the bar.
- **Revisit when:** the brand palette is redesigned (#72), or dark mode gets its own axe pass.

## 2026-12-16 - Redesign tokens: persimmon on porcelain, Plus Jakarta Sans (#269)

- **Decision:** The default `orange` theme becomes warm porcelain / espresso (light) and obsidian (dark) with a persimmon primary (`#BC3209` light, `#FF7043` dark). The vivid brand persimmon `#FA5425`, peach, lavender and butter are plain CSS variables for fills and artwork. Latin type moves from Geist to Plus Jakarta Sans: `next/font` on the web, `@fontsource-variable/plus-jakarta-sans` bundled in the extension (replaces `@fontsource-variable/geist`). The website adds Instrument Serif italic for one accent word. Motion durations and easings are shared CSS variables.
- **Why:** The approved direction (#269) asks for one warm, recognisable system across web and panel. White on `#FA5425` is 3.3:1, so actions use the deeper persimmon and keep AA.
- **Alternatives rejected:** dark text on the vivid persimmon (links and small primary text on porcelain would still fail); extras inside `ThemeColors` (forces nine theme files to change); a second sans for display (two similar sans faces, more weight); a new named theme (the token test, env default and store art all key on `orange`).
- **Revisit when:** the template's other eight themes and the header customizer are removed (#268).

## 2026-12-24 - Server failures alert the owner through Sentry (#360)

- **Status:** Accepted for the code. Off until the owner sets `SENTRY_DSN`; in production only after the privacy policy names Sentry.
- **Decision:** The server reports failures to Sentry (free plan, EU) from fixed lists only: type, code, status, area, route pattern, release and stack frames. Never the error's message, a request or an account. The monitoring package now uses `@vercel/functions` (already in the auth package) for `waitUntil`: the report is sent after the answer.
- **Why:** errors only went to the Vercel log, which nobody watches. Cleaning free text let names through in review, so no free text is sent.
- **Alternatives rejected:** the full Sentry SDK setup (collects requests and runs in the browser); waiting for the report before answering (slows every failure).
- **Revisit when:** the free plan's monthly limit is reached.

## 2026-12-24 - Peach means "not sent yet": one brand guide, one set of colors (#350)

- **Status:** Accepted (owner). `docs/BRAND.md` is the guide; it replaces the color rules of 2026-12-16 (#269).
- **Decision:** Peach marks only what is yours and not final: an unsent reply or invitation, a plan that is not confirmed, Autopilot's message while you can cancel it, your waitlist message before you send it. Six rules change:
  1. The peach wash behind the panel and the peach field behind the home page go. Pages are white, or near black in dark.
  2. "One ink card per screen" ends. The next move is an outlined card.
  3. Peach is `#FFC497` in light and dark (was `#FFE5D2` and `#4B332B`). The app icon keeps its own peach.
  4. The focus ring is ink, not green. Green means confirmed.
  5. The selected tab gets a bar and bold text, and the main button is ink, never peach.
  6. Their messages are soft grey bubbles, not white cards with a border.
- **How:** the states `draft`, `sent` and `theirs` are part of every theme object (`themes/colors/states.ts`, added in `themes.ts`), so the panel, the website and the emails read one source and the eight template themes stay untouched. "Confirmed" is `success`, "stop" is `destructive`. Quiet fills share the grey of `theirs`, so no hover is peach. Lavender, butter, violet, persimmon and Instrument Serif are removed.
- **Why:** one color with one meaning is a rule a user learns in a second, and it proves "you press send". Peach used to mark tabs, avatars and buttons too, so it meant nothing, and it sat outside the tested theme.
- **Alternatives rejected:** a plain CSS variable for peach, as before (emails and tests cannot read it); a darker peach for dark mode (the state would look different at night).
- **Revisit when:** testers do not read peach as "not sent".

## 2026-12-27 - A set date is a calm green; black stays the main color

- **Status:** Accepted (owner), after comparing black, blue and violet on the real panel.
- **Decision:** The main button, what you picked and what you sent stay ink. A set date is pale green (`confirmed`, deep green in dark) with a solid `success` check on it, not a solid green block.
- **Why:** a set date needs nothing from the user, so it must not be louder than the main button. Pale green and peach look alike to people with red-green color blindness, so the dark check always goes with it.
- **Alternatives rejected:** blue (replaces "press send and it turns ink"); violet (close to other dating tools).
- **Revisit when:** testers confuse the main button with an option they picked.

## YYYY-MM-DD - Title

- **Decision:**
- **Why:**
- **Alternatives rejected:**
- **Revisit when:**
