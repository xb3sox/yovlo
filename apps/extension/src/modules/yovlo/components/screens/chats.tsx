import { useEffect, useMemo, useRef, useState } from "react";

import { intlLocale } from "@workspace/shared/utils";
import { Button } from "@workspace/ui-web/button";
import { Icons } from "@workspace/ui-web/icons";

import { Dock } from "~/modules/yovlo/components/panel/dock";
import {
  Avatar,
  Card,
  DatePill,
  DraftLine,
  EmptyState,
  Pill,
  ROWS,
  Row,
  Section,
  ago,
  flagText,
  lastLine,
  useNav,
} from "~/modules/yovlo/components/panel/kit";
import { useAwayNotice } from "~/modules/yovlo/components/panel/notices";
import { openChat } from "~/modules/yovlo/components/panel/shared";
import { TesterSurvey } from "~/modules/yovlo/components/panel/survey";
import { prefetchPhotoNotes } from "~/modules/yovlo/lib/ai";
import { withTriage } from "~/modules/yovlo/lib/analyze";
import { isNewMatch } from "~/modules/yovlo/lib/auto-draft";
import {
  useAutomation,
  useSettings,
  useSiteConversations,
  useT,
  useTinderOpen,
} from "~/modules/yovlo/lib/hooks";
import { inboxOf } from "~/modules/yovlo/lib/inbox";
import { matchesOf, whenOf } from "~/modules/yovlo/lib/journey";
import { nextRowIndex, tabStopId } from "~/modules/yovlo/lib/list-keys";
import { useSendStates } from "~/modules/yovlo/lib/send-state";

import type { KeyboardEvent } from "react";
import type { Detail } from "~/modules/yovlo/components/panel/kit";
import type { Move } from "~/modules/yovlo/lib/learn";
import type { Conversation } from "~/modules/yovlo/lib/storage";

/** Everyone else, before "Show all". */
const SHORT_LIST = 5;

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

/** Who needs you, best first; then everyone else. */
export const Chats = () => {
  const { t } = useT();
  const [isLong, setIsLong] = useState(false);
  const { all, next, waiting, scams, yours, auto, rest } = useInbox();
  const away = useAwayNotice();
  const matches = useMemo(() => matchesOf(all), [all]);
  useEffect(() => void prefetchPhotoNotes(matches), [matches]);
  const shown = isLong ? rest : rest.slice(0, SHORT_LIST);

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-[2rem] leading-tight font-extrabold tracking-tight text-balance rtl:tracking-normal">
        {waiting
          ? t("chats.waitingForYou", { count: waiting })
          : t(next || yours.length ? "tab.chats" : "chats.noOne")}
      </h1>
      {all.length ? null : (
        <EmptyState
          icon={<Icons.MessageCircle />}
          text={t("chats.empty")}
          action={
            // The notice above already has this button.
            away ? undefined : (
              <Button size="lg" onClick={() => openChat()}>
                {t("common.openTinder")}
              </Button>
            )
          }
        />
      )}
      {next ? <NextMove key={next.conversation.matchId} move={next} /> : null}
      <Dock />
      <Rows>
        {scams.length ? <Group title={t("chats.scam")} chats={scams} /> : null}
        {yours.length ? (
          <Group title={t("chats.yourTurn")} chats={yours} />
        ) : null}
        {auto.length ? (
          <Group title={t("chats.allHandled")} chats={auto} />
        ) : null}
        {rest.length ? (
          <Group title={t("chats.everyoneElse")} chats={shown} />
        ) : null}
      </Rows>
      {shown.length < rest.length ? (
        <Button
          variant="ghost"
          className="-mt-3 h-11 self-start"
          onClick={() => setIsLong(true)}
        >
          {t("chats.showAll", { n: rest.length })}
        </Button>
      ) : null}
      <TesterSurvey />
    </div>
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

const Group = ({ title, chats }: { title: string; chats: Conversation[] }) => (
  <Section title={title}>
    <ul className={ROWS}>
      {chats.map((c) => (
        <li key={c.matchId}>
          <ChatRow c={c} />
        </li>
      ))}
    </ul>
  </Section>
);

/** One person: their last words, or what is up with the chat. */
export const ChatRow = ({ c }: { c: Conversation }) => {
  const { t, locale } = useT();
  const nav = useNav();
  const { out } = useSendStates();
  const state = out(c)?.state;
  const sentAt = c.messages.at(-1)?.sentAt;

  return (
    <Row
      // Clear of the bottom bar when the keyboard scrolls it into view.
      className="scroll-mt-4 scroll-mb-28"
      matchId={c.matchId}
      name={c.name}
      photo={c.photo}
      flagged={Boolean(c.flags?.length)}
      title={
        <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
          <span className="min-w-[4ch] truncate">{c.name}</span>
          {c.date ? <DatePill date={c.date} /> : null}
        </span>
      }
      subtitle={
        c.flags?.length ? (
          flagText(c, t)
        ) : state ? (
          <span className="whitespace-normal">{t(`chat.status.${state}`)}</span>
        ) : isNewMatch(c) ? (
          t("chats.newMatch")
        ) : (
          lastLine(c, t("common.you"))
        )
      }
      right={
        c.draft && !state && !c.flags?.length ? (
          <Pill tone="draft">
            <Icons.Pencil /> {t("chat.ready")}
          </Pill>
        ) : sentAt ? (
          <span className="text-muted-foreground text-xs tabular-nums">
            {ago(Date.parse(sentAt), locale)}
          </span>
        ) : null
      }
      onClick={() => nav.open({ screen: "chat", matchId: c.matchId })}
    />
  );
};

/** The button does what it says: planning opens the planner, writing starts. */
const ctaOf = ({ kind, conversation: { draft } }: Move) => {
  if (kind !== "confirm" && draft)
    return draft.kind === "date" ? "reviewInvite" : "review";
  return kind === "send" ? "review" : kind;
};

/** Where that button leads. */
export const moveDetail = (move: Move): Detail => {
  const cta = ctaOf(move);
  const { matchId } = move.conversation;
  return cta === "date"
    ? { screen: "plan", matchId }
    : { screen: "chat", matchId, write: cta === "reply" || cta === "revive" };
};

/** The one thing worth doing now, with its own primary button. */
export const NextMove = ({ move }: { move: Move }) => {
  const { t, locale } = useT();
  const nav = useNav();
  const c = move.conversation;
  const isHello = isNewMatch(c);
  // A yes without a day is not "your plan": the label says how it stands.
  const plan = c.date?.stage === "proposed" ? c.date : null;
  const planAt = whenOf(plan?.when);
  const cta = ctaOf(move);

  return (
    <Card className="shadow-float flex flex-col gap-4 rounded-4xl p-5">
      <div className="flex items-center gap-3">
        <Avatar name={c.name} photo={c.photo} className="size-14 text-lg" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h2 className="text-lg leading-snug font-bold wrap-anywhere">
            {isHello
              ? t("move.hello", { name: c.name })
              : t(`move.${move.kind}`, { name: c.name })}
          </h2>
          <span
            dir="auto"
            className="text-muted-foreground line-clamp-2 text-sm"
          >
            {isHello ? t("chats.newMatch") : lastLine(c, t("common.you"))}
          </span>
          {c.date && !plan ? <DatePill date={c.date} /> : null}
        </span>
      </div>
      {c.draft ? (
        <DraftLine
          text={c.draft.text}
          // "Your reply to X is ready" already says it.
          label={
            move.kind === "send" && !isHello
              ? undefined
              : t(
                  c.draft.kind === "date"
                    ? "plan.invitationUnsent"
                    : "chat.draftUnsent",
                )
          }
          isLarge
        />
      ) : null}
      {plan ? (
        <div className="bg-draft text-draft-foreground min-w-0 rounded-2xl px-4 py-2.5">
          <p className="flex items-center gap-1.5 text-xs font-semibold">
            <Icons.Clock aria-hidden className="size-3.5 shrink-0" />
            {t("plan.unconfirmed")}
          </p>
          <p className="truncate text-sm">
            <strong className="font-semibold">
              {planAt === null
                ? t("dates.noDay")
                : shortDate(locale).format(planAt)}
            </strong>
            {plan.place ? ` · ${plan.place}` : null}
          </p>
        </div>
      ) : null}
      <Button
        size="lg"
        className="w-full"
        // Back from the chat returns the keyboard here.
        data-match={c.matchId}
        onClick={() => nav.open(moveDetail(move))}
      >
        {t(`today.cta.${isHello ? (c.draft ? "reviewHello" : "hello") : cta}`)}
      </Button>
    </Card>
  );
};

const shortDate = (locale: string) =>
  new Intl.DateTimeFormat(intlLocale(locale), {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
