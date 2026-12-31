# Design

Layout and motion for the YOVLO side panel (browser extension) and, in the `Web` section, the
website and dashboard. Colors, type, shapes, components and voice live in
[`docs/BRAND.md`](docs/BRAND.md).

## Direction

- **Feel (3 words):** calm, warm, honest.
- **Direction:** the hand-lettered wordmark, ink actions, white cards on a soft grey page (near black in dark), and peach only for what
  is not sent or not confirmed yet.
- **Product:** a dating assistant in a narrow browser side panel next to the dating site.
  It sorts chats, drafts replies in the user's voice and tracks dates. The user approves
  every action. Never pushy, never playful at the user's expense.
- **References:** the shipped panel itself (`apps/extension/store-assets/`).

## Canvas

- Side panel, 380 px wide, full height. Single column. No horizontal scroll.
- 16 px page padding. 12 px gap between cards.
- Home is the first screen; every other page opens from it and has Back. Its header has search, Dates and Settings as
  icons beside the wordmark. "This week" opens from Dates.
- Home leads with how many chats need an answer and one line about today. Then the next confirmed date as a pale green button,
  and one list: name, last words, and what a tap does ("Ready", "Write", "Open"). A possible scam is an ordinary row, last,
  with no such word; its chat carries the warning. Everyone else is in search.
- The dock at the bottom of home says what runs by itself, opens Autopilot and always has Pause or Resume. The next
  automatic message shows there with its countdown and Cancel; elsewhere it shows above the page.
- One notice at a time, above the screen, safety first: a message about to go out, one that may have gone out, automatic
  messages stopped, paused, a Tinder tab to refresh, Tinder closed, news, then an AI that is missing. The next shows when this one is solved.
- In a chat, **Ask** opens Ask out, Number, Snapchat and Instagram. Everything rare is behind "…": Not like me, Notes,
  Check photo, Open in Tinder, Autopilot here.
- A chat shows only what Tinder does not. In the header: who (small photo, name) and the next step. Then **YOVLO
  remembers**, up to three facts; the last message as a bubble (six lines at most, two on a short panel); then one reply
  box and two buttons, Ask and Write a reply or Send, at the bottom. The box turns peach with a draft and holds one line on
  why this reply, the versions, New reply, **Adjust** (tone, and the accent where there is a choice) and the free drafts
  left. A new account is a warning on the screen; any other account age is in Notes. The chat itself is in Tinder, beside it.
- Show nothing rather than a guess: a fact or a reason appears only with the match's own words behind it. A fact opens
  the message it came from and can be removed, with Undo.
- The panel and Tinder show the same chat. A name tapped in the panel opens there; a chat clicked in Tinder opens its
  reply here, from home or another chat only. YOVLO's own clicks never move the panel, and a tap never moves Tinder while replies are automatic, or off the swipe page while Like people works.
  On the user's turn the text box is always there, with or without a draft or an AI. On theirs it is one tap away. Words the user typed are never lost: they stay until
  sent, and can be restored when a draft replaces them. They live in memory only (`lib/unsent.ts`).
- Never more than one Pause or Resume on a screen. Home always has it; other pages only while something runs by itself
  or is paused (`one-pause.test.tsx`).
- After Send: "Sent to Noa", Write more and "Next: Lina". On their turn: "Waiting for Noa" and the same buttons, until
  they answer or have been quiet for days.
- Autopilot has everything about likes in one card: the switch, today's count, the number a day, the pace, and who gets one.
- Dates leads with the next confirmed date as one pale green ticket, then "Did you meet?" once per date, then what waits,
  "This week", and past dates on tap.
- Moods are words, never emoji.
- English and Arabic in light and dark modes. Use logical spacing for RTL.

## Colors, type, shapes and components

All in [`docs/BRAND.md`](docs/BRAND.md): the peach rule, the color table with token names, type
faces, shapes, icons and one rule per component. Voice too. Do not copy values here.

- **Panel type sizes:** screen title 30 px / 800, setup title 36 px / 800, card title 14 px / 600, name in a list 15 px / 500,
  last words and what a tap does in a list 14 px, meta line 12 px / 400 with a
  12 px leading icon, button 14 px / 600, label 12 px / 500. No letter spacing in Arabic.
- **Panel controls:** small buttons are 32 px tall with a 44 px tap area, icons 16 px. Buttons in a row
  share the width equally.
- **Switch between two or three:** grey pill track; the selected side is a raised pill ("Ask", "Off").
- **Settings:** one list in two groups. A row is an icon tile, a name, what is set now, and a chevron; it opens a page of its own. Language and Appearance switch right in the list.
- **Row or card of a person:** avatar (44 px circle), then title and meta lines, then a state label at
  the trailing edge. A button row sits under it.
- **Empty state** (`EmptyState` in the panel kit): a card, 36 px vertical / 20 px side padding,
  12 px gap, centred. A 24 px ink icon on a 48 px grey tile, then
  one line of 14 px quiet text that says what will show here, then at most one small button as
  the way forward. Never a blank screen.

## Motion

Tokens live in `packages/ui/shared/src/styles/globals.css`.

| Token                  | Value                            | Use                                                  |
| ---------------------- | -------------------------------- | ---------------------------------------------------- |
| `--duration-instant`   | 100 ms                           | Press feedback                                       |
| `--duration-micro`     | 150 ms                           | Hover, toggles, chevrons                             |
| `--duration-component` | 220 ms                           | Menus, cards, disclosure                             |
| `--duration-layout`    | 300 ms                           | Screen and list changes                              |
| `--duration-story`     | 600 ms                           | Website storytelling (the line may take up to 1.6 s) |
| `ease-out-soft`        | `cubic-bezier(0.22, 1, 0.36, 1)` | Entrances                                            |
| `ease-in-out-soft`     | `cubic-bezier(0.65, 0, 0.35, 1)` | Drawn lines, moves                                   |

- Transform and opacity only. No layout properties.
- Nothing delays an action the user repeats (send, pick, switch tab).
- Loops run only on screen, have a pause control and rest on a complete frame.
- Under reduced motion: end state, no fades, loops start paused. Exception: the live edge stays put and slowly fades, because it says YOVLO acts by itself; Pause ends it.
- One library: `motion` (already a dependency). CSS transitions first.

### Built

| Piece             | Where                                                         | Behaviour                                                                                                                                          |
| ----------------- | ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Home page story   | `apps/web/.../home/home.module.css`                           | The line, the photos and the drawings on them. CSS only; finished pictures under reduced motion                                                    |
| Home page demo    | `apps/web/.../home/film.tsx`                                  | Plays while on screen, has a pause button and steps to open; under reduced motion each step shows its last frame                                   |
| Live edge         | `apps/extension/src/assets/styles/globals.css` (`yovlo-live`) | Existing; marks running automation                                                                                                                 |
| Screen enter      | `apps/extension/src/modules/yovlo/app.tsx` (`yovlo-screen`)   | Home: fade + 4 px rise, 150 ms. Detail: from inline-end 12 px, 220 ms. Back: from inline-start. Enter only, RTL mirrored, no transform left behind |
| Scroll restore    | `app.tsx` (`scrolls`, `restore`)                              | Back returns to the scroll offset the detail was opened from                                                                                       |
| Draft replacement | `chat.tsx` `Suggestion` (`yovlo-swap-a/b`)                    | Box text fades 0.4 to 1 in 220 ms when a draft or option replaces it; never on typing                                                              |
| Send confirmation | `chat.tsx` `SendState` (`yovlo-pop`)                          | The sent check scales 0.8 to 1 once                                                                                                                |
| Fixed header      | extension `globals.css` (`yovlo-top`)                         | Stays on top while the page scrolls under it; scrolls away in a window under 24 rem high                                                           |
| Press feedback    | extension `globals.css` (`yovlo-press`)                       | `scale(0.985)` on `:active`, 100 ms; apply per control                                                                                             |

Not built: list-to-chat continuity. Some components still use literal durations; move them to the
tokens when you touch them.

## Rules

- Components come from `packages/ui` (shadcn/ui) and the panel kit. No one-off styles.
- Every screen: empty, loading, error and success states.
- WCAG 2.2 AA: contrast, focus ring, keyboard path, reduced motion.
- One primary button per card at most.
- Peach only for what is not sent or not confirmed yet; red only for stop; green only for confirmed.
- Every state is told by words and an icon, never by colour alone.
- Titles truncate before the pill does; meta lines truncate with an ellipsis.
- No fake data. Avatars are initials. No photographs inside the panel but people's own profile photos.
- Website home: what is real is photographed, what YOVLO adds is drawn. Rules: `docs/BRAND.md`, Pictures.

## Web

Covers the marketing site (`apps/web/src/modules/marketing`) and the dashboard
(`apps/web/src/app/[locale]/dashboard`). Tokens, voice and the rules above apply unchanged,
with one exception for wide pages: the type scale below replaces the panel sizes.

### Canvas

- Content width 1152 px max (`max-w-6xl`), 24 px side padding, 16 px under 640 px. Home and
  safety: 1216 px, 32 px side padding, 24 px under 640 px (`home/layout.tsx`).
- Section rhythm: 96 px between sections on desktop, 64 px on mobile (home: 144, 104 and
  88 px). One idea per section.
- Body text 16 to 18 px, 65 characters per line at most. Headings use `text-balance`.
- Light and dark, English and Arabic. Arabic mirrors the layout: logical classes
  only (`ms-`, `ps-`, `start-`, `text-start`), directional icons flip.

### Type

| Role            | Size (desktop / mobile) | Weight | Tracking |
| --------------- | ----------------------- | ------ | -------- |
| Display (hero)  | 124 / 51 px, fluid      | 800    | -5%      |
| Section heading | 56 / 35 px, fluid       | 750    | -3%      |
| Card title      | 18 px                   | 600    | 0        |
| Body            | 18 / 16 px              | 400    | 0        |
| Meta, captions  | 14 px                   | 400    | 0        |

Plus Jakarta Sans throughout. Sentence case, also on badges and buttons. One display heading per page.
Headlines on the home page are drawn shapes with real text behind them (`home/drawn.tsx`); every other text and page keeps the reading face.

### Landing page order

Every part of the story is a speech bubble, and one hand-drawn line runs through all of them.

1. **Hero:** a peach message nobody has sent. One line, one sentence, one primary button, and a real Send:
   the bubble turns ink and gets an answer. Nothing leaves the page.
2. **Why chats die:** four stacked cards, each a real object with what is missing drawn on it, a title and one short line.
3. **Live window:** one chat from their message to a date, with a switch between "You send" and Autopilot.
   It says that the people are AI-made and the chats made up, and on Autopilot also its limits and the risk.
4. **Voice:** one invitation in four accents. It changes only when picked.
5. **Safety**, **Privacy**, **Pricing** and three **FAQ** on the calm page: a drawn title, at most one big number that is
   true today, plain words, and the long version one press away.
6. **Close:** the date, where the line ends as a heart, with the waitlist form or the store buttons.

The live window takes its words from the extension's translations.

No testimonials, logo walls, user counts or star ratings until real ones exist
(`docs/BRAND.md`, proof points). The non-affiliation line stays in the hero and footer.

### Depth and motion

- As in the panel: white cards on the soft grey page with `shadow-soft`. No glass, no gradients.
- Home only: full bubbles in peach, ink, mint and the soft person colors, each part of the story in its own.
- Elsewhere motion is an entrance: opacity and up to 16 px of translate, 200 to 400 ms, once per element.
- Home: the hero moves once, in under 4 seconds, and its words and button are there from the first paint. Below it
  the line and the drawings follow the scroll in CSS (`animation-timeline`), never in a script. The scroll itself is
  never held or slowed. Without support everything is drawn from the start.
- No marquee, no cursor effects.
- Under reduced motion every element renders in its end state.
- Hover: border or background step, 150 ms. Nothing moves on hover except a 1 px lift on
  primary buttons.

### Pricing

- One primary button on the page, on the plan we recommend. The other plan is secondary.
- A badge needs a fact behind it. No "most popular" before there is sales data.
- Price, period, trial length and refund link sit together above the feature list.
- The account selector shows only when the signed-in user belongs to an organisation.

### Dashboard

- Personal dashboard: three plain links (Home, Billing, Settings), a rail on desktop and a bar at the bottom of phones. One 640 px column of short groups. Home says first whether the extension is linked, then the goal, two 7-day numbers, the next dates and the plan. Charts only where a paid plan promises one (weekly dates). Settings is one page: what people change often is a line with its control, the rest opens in place and shows how it is set. Leaving unsaved text asks first. No fake metrics, and no separate library.
- Every list, table and chart has empty, loading (skeleton, same layout), error (what
  failed, retry) and success states. Empty states follow the panel's `EmptyState` spec.
- Charts use the theme tokens, label axes with words and units, and never rely on colour
  alone. Numbers are real or absent; no sample data.

- Before the store launch the empty dashboard says that YOVLO is not out yet and what will show.

### Cookie banner

- It is a bar at the bottom, and the page ends where it starts: the body scrolls
  above it, so it never covers a button or a focused field (`banner-room.ts`, `globals.css`).
- It is in the page's HTML and shows with the first paint, never later. A press before the
  scripts arrive counts (`early-banner.ts`). Only c15t saves a choice or allows analytics.
- While it is open it comes first in the reading and Tab order.
- Back, Forward and a reload keep the reader's place, as they do without the bar.
- It takes at most half of the screen and scrolls inside; button texts wrap. Under 320 px the buttons stack.
- From 768 px the words and the buttons sit side by side.
- Customize, Reject all and Accept all look the same. Declining is never harder than accepting.
- An open dialog or menu sits above it.

### Component sources

- First `packages/ui/web` (shadcn/ui, style `base-vega` on Base UI).
- Then registries that ship a Base UI version or use no primitive library. Each new source
  needs a line in `DECISIONS.md`, installs as source into `packages/ui/web`, and is checked
  for: no `@radix-ui/*` import, logical (RTL-safe) classes, reduced-motion handling, an MIT
  or equally permissive licence. Paid tiers need the owner's yes.
- Not allowed: effects that exist to impress (beams, meteors, spotlight cursors, 3D tilt,
  animated gradients). They break "calm" and the motion rule.

### References

Patterns to study, not to copy: `vibrant.design` section pages (hero, bento, pricing, CTA),
Mobbin (dashboard and onboarding flows), `saasui.design` (empty states, settings, pricing).
The product itself stays the main reference: `apps/extension/store-assets/`.

### Review checklist

A change to a web page passes when each line is true: one display heading; one primary
button per view; real captures only; sentence case; logical classes only; states covered;
motion is entrance-only and off under reduced motion; 0 axe violations; LCP, INP and CLS
within `CONSTRAINTS.md`; en, es and ar checked, ar in RTL.
