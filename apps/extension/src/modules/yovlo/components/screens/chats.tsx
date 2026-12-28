import { useEffect, useMemo, useRef } from "react";

import { intlLocale } from "@workspace/shared/utils";
import { Button } from "@workspace/ui-web/button";
import { Icons } from "@workspace/ui-web/icons";

import { Dock } from "~/modules/yovlo/components/panel/dock";
import {
  DatePill,
  DoneMark,
  Pill,
  ROWS,
  Row,
  lastLine,
  useNav,
} from "~/modules/yovlo/components/panel/kit";
import { useAwayNotice } from "~/modules/yovlo/components/panel/notices";
import { openChat } from "~/modules/yovlo/components/panel/shared";
import { TesterSurvey } from "~/modules/yovlo/components/panel/survey";
import { prefetchPhotoNotes } from "~/modules/yovlo/lib/ai";
import { useAiNeed } from "~/modules/yovlo/lib/ai-need";
import { withTriage } from "~/modules/yovlo/lib/analyze";
import { isNewMatch, isStub } from "~/modules/yovlo/lib/auto-draft";
import { datesView, dayName, startOfDay } from "~/modules/yovlo/lib/dates-view";
import {
  useActivity,
  useAutomation,
  useLikeState,
  useNow,
  useSettings,
  useSiteConversations,
  useT,
  useTinderOpen,
} from "~/modules/yovlo/lib/hooks";
import { inboxOf } from "~/modules/yovlo/lib/inbox";
import { matchesOf, whenOf } from "~/modules/yovlo/lib/journey";
import { likesToday } from "~/modules/yovlo/lib/likes";
import { nextRowIndex, tabStopId } from "~/modules/yovlo/lib/list-keys";
import { useSendStates } from "~/modules/yovlo/lib/send-state";

import type { KeyboardEvent } from "react";
import type { Detail } from "~/modules/yovlo/components/panel/kit";
import type { Move } from "~/modules/yovlo/lib/learn";
import type { ActivityKind, Conversation } from "~/modules/yovlo/lib/storage";

/** Who needs the user, from what is saved now. */
export const useInbox = () => {
  const raw = useSiteConversations();
  const settings = useSettings();
  const { paused } = useAutomation();
  const tinder = useTinderOpen();
  const { moves, out } = useSendStates();
  // Re-triage at render: ages move on even without a sync.
  const all = useMemo(() => raw.map((c) => withTriage(c)), [raw]);
  return {
    all,
    ...inboxOf(all, {
      moves: moves(all, all.length),
      // Nobody knows if these went out: only the user can look.
      toCheck: all.filter((c) => out(c)?.state === "unsure"),
      settings,
      canRun: !paused && tinder !== false,
    }),
  };
};

/** Home: who needs an answer, best first. Everyone else is in Search. */
export const Chats = () => {
  const { t } = useT();
  const { all, people, waiting } = useInbox();
  const away = useAwayNotice();
  const now = useNow();
  const matches = useMemo(() => matchesOf(all), [all]);
  useEffect(() => void prefetchPhotoNotes(matches), [matches]);

  return (
    <div className="flex flex-1 flex-col gap-4">
      {all.length ? (
        <>
          <div>
            <h1 className="text-[2rem] leading-tight font-extrabold tracking-tight text-balance rtl:tracking-normal">
              {waiting
                ? t("chats.toAnswer", { count: waiting })
                : // A message to check is not an answer, but not nothing.
                  t(people.length ? "tab.chats" : "chats.noOne")}
            </h1>
            <Today now={now} />
          </div>
          <NextDate chats={all} now={now} />
          {people.length ? (
            <Rows>
              <ul aria-label={t("tab.chats")} className={ROWS}>
                {people.map((c) => (
                  <li key={c.matchId}>
                    <ChatRow c={c} />
                  </li>
                ))}
              </ul>
            </Rows>
          ) : (
            <p className="text-muted-foreground text-sm">{t("chats.empty")}</p>
          )}
        </>
      ) : (
        <div
          role="status"
          className="my-auto flex flex-col items-center gap-3 px-4 text-center"
        >
          <h1 className="text-[2rem] leading-tight font-extrabold tracking-tight text-balance rtl:tracking-normal">
            {t(away ? `status.${away}` : "chats.none")}
          </h1>
          <p className="text-muted-foreground text-sm text-balance">
            {t(away ? `status.${away}Desc` : "chats.noneDesc")}
          </p>
          <Button size="lg" className="mt-2" onClick={() => openChat()}>
            {t("common.openTinder")}
          </Button>
        </div>
      )}
      <TesterSurvey />
      <Dock />
    </div>
  );
};

/** What was done today, in one line. Nothing yet: no line. */
const Today = ({ now }: { now: number }) => {
  const { t, locale } = useT();
  const { actions } = useSettings();
  const { likes } = likesToday(useLikeState(), now);
  const since = startOfDay(now);
  const today = useActivity().filter((a) => a.at >= since);
  const count = (...kinds: ActivityKind[]) =>
    today.filter((a) => kinds.includes(a.kind)).length;
  const replies = count("sent", "followUp", "invite");
  const dates = count("date");
  const done = [
    actions.like === "auto" && likes > 0 && t("chats.likes", { count: likes }),
    replies > 0 && t("chats.replies", { count: replies }),
    dates > 0 && t("chats.dates", { count: dates }),
  ].filter((text) => text !== false);
  if (!done.length) return null;
  return (
    <p className="mt-1 text-sm">
      <b className="font-semibold">{t("chats.today")}</b>{" "}
      {done.join(locale === "ar" ? "، " : ", ")}
    </p>
  );
};

/** The next confirmed date, one tap from the rest. */
const NextDate = ({ chats, now }: { chats: Conversation[]; now: number }) => {
  const { t, locale } = useT();
  const nav = useNav();
  const { featured, confirmed } = datesView(chats, now);
  const at = whenOf(featured?.date?.when);
  if (!featured || at === null) return null;
  const more = confirmed.filter((c) => (whenOf(c.date?.when) ?? 0) > now);
  const time = new Intl.DateTimeFormat(intlLocale(locale), {
    hour: "numeric",
    minute: "2-digit",
  }).format(at);
  const text = t("chats.nextDate", {
    name: featured.name,
    when: `${dayName(at, now, locale)} ${time}`,
  });
  return (
    <button
      type="button"
      onClick={() => nav.open({ screen: "dates" })}
      className="yovlo-press bg-confirmed text-confirmed-foreground shadow-soft flex min-h-12 w-full items-center gap-3 rounded-3xl px-4 py-2 text-start text-sm font-semibold"
    >
      <Icons.CalendarHeart
        aria-hidden
        className="text-success size-5 shrink-0"
      />
      <span className="min-w-0 flex-1 break-words">
        {more.length
          ? t("chats.moreDates", { date: text, count: more.length })
          : text}
      </span>
      <DoneMark />
      <span className="sr-only">{t("date.confirmed")}</span>
    </button>
  );
};

/**
 * Lists with one tab stop: arrows, Home and End move between people, in every
 * group; Enter and Space stay the button's.
 */
export const Rows = ({ children }: { children: React.ReactNode }) => {
  const ref = useRef<HTMLDivElement>(null);
  const active = useRef<string | null>(null);
  const rows = () => [
    ...(ref.current?.querySelectorAll<HTMLElement>("[data-match]") ?? []),
  ];
  // Rows come and go as chats sync: keep exactly one reachable with Tab.
  useEffect(() => {
    const list = rows();
    const stop = tabStopId(
      list.map((r) => r.dataset.match!),
      active.current,
    );
    for (const r of list) r.tabIndex = r.dataset.match === stop ? 0 : -1;
  });

  return (
    <div
      ref={ref}
      role="group"
      className="flex flex-col gap-5 empty:hidden"
      onFocus={(e) => {
        const row = (e.target as HTMLElement).closest<HTMLElement>(
          "[data-match]",
        );
        if (!row) return;
        active.current = row.dataset.match!;
        for (const r of rows()) r.tabIndex = r === row ? 0 : -1;
      }}
      onKeyDown={(e: KeyboardEvent<HTMLElement>) => {
        if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
        const list = rows();
        const next = nextRowIndex(
          e.key,
          list.findIndex((r) => r === document.activeElement),
          list.length,
        );
        const target = next === null ? undefined : list[next];
        if (!target) return;
        e.preventDefault();
        target.focus();
      }}
    >
      {children}
    </div>
  );
};

/** One person: their last words, or what is up with the chat. */
export const ChatRow = ({ c }: { c: Conversation }) => {
  const { t } = useT();
  const nav = useNav();
  const { out } = useSendStates();
  const state = out(c)?.state;
  // A possible scam gets no nudge to answer.
  const isYours = !state && !c.flags?.length;
  const isNext =
    isYours && !c.draft && !c.date && c.triage?.category === "needs_reply";
  // Writes on the tap, unless nobody can or it would spend a free draft.
  const { writesOnOpen } = useAiNeed(c);
  const isToWrite = isNext && writesOnOpen;

  return (
    <Row
      // Clear of the dock when the keyboard scrolls it into view.
      className="scroll-mt-4 scroll-mb-28"
      matchId={c.matchId}
      name={c.name}
      photo={c.photo}
      title={
        <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
          <span className="min-w-[4ch] truncate">{c.name}</span>
          {c.date ? <DatePill date={c.date} /> : null}
        </span>
      }
      subtitle={
        state ? (
          <span className="whitespace-normal">{t(`chat.status.${state}`)}</span>
        ) : isNewMatch(c) ? (
          t("chats.newMatch")
        ) : (
          lastLine(c, t("common.you"))
        )
      }
      right={
        isYours && c.draft ? (
          <Pill tone="draft" className="text-sm">
            <Icons.Pencil /> {t("chat.ready")}
          </Pill>
        ) : isNext ? (
          <span className="text-muted-foreground shrink-0 text-sm">
            {t(
              // Not read yet: Tinder opens it first.
              isToWrite && !isStub(c) ? "chats.write" : "chats.open",
            )}
          </span>
        ) : null
      }
      onClick={() =>
        nav.open({ screen: "chat", matchId: c.matchId, write: isToWrite })
      }
    />
  );
};

/**
 * Where the next person's chat opens: planning, writing, or just the chat.
 * Writing only where opening may start a draft (`writesOnOpen`): a free draft
 * is never spent by going to the next chat.
 */
export const moveDetail = (
  { kind, conversation }: Move,
  writesOnOpen: boolean,
): Detail => {
  const { matchId, draft } = conversation;
  return kind === "date" && !draft
    ? { screen: "plan", matchId }
    : {
        screen: "chat",
        matchId,
        write:
          writesOnOpen && !draft && (kind === "reply" || kind === "revive"),
      };
};
