import { useEffect, useMemo, useRef, useState } from "react";

import { intlLocale } from "@workspace/shared/utils";
import { cn } from "@workspace/ui";
import { Badge } from "@workspace/ui-web/badge";
import { Button } from "@workspace/ui-web/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@workspace/ui-web/dropdown-menu";
import { Icons } from "@workspace/ui-web/icons";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui-web/select";

import {
  AiNotice,
  DraftProblem,
  FreeDraftsLeft,
  useNeedsAi,
} from "~/modules/yovlo/components/panel/ai-notice";
import {
  Avatar,
  Card,
  EmptyState,
  HIT,
  ScreenHeader,
  Section,
  SwitchRow,
  flagText,
  useNav,
} from "~/modules/yovlo/components/panel/kit";
import {
  checkPhoto,
  openChat,
  openTinderProfile,
} from "~/modules/yovlo/components/panel/shared";
import { NextMove, useInbox } from "~/modules/yovlo/components/screens/chats";
import { draftFor, generateInsight } from "~/modules/yovlo/lib/ai";
import { useAiNeed } from "~/modules/yovlo/lib/ai-need";
import { withTriage } from "~/modules/yovlo/lib/analyze";
import { bestWay } from "~/modules/yovlo/lib/ask";
import { isStub, waitsForPlan } from "~/modules/yovlo/lib/auto-draft";
import {
  NEW_ACCOUNT_DAYS,
  accountCreated,
  ageInDays,
} from "~/modules/yovlo/lib/fake";
import {
  useConversations,
  useProfile,
  useSettings,
  useT,
} from "~/modules/yovlo/lib/hooks";
import { dateReadiness, looksConfirmed } from "~/modules/yovlo/lib/learn";
import { draftErrorKey } from "~/modules/yovlo/lib/llm";
import { outboxOp } from "~/modules/yovlo/lib/outbox";
import {
  afterArrival,
  isEdit,
  isSameText,
  openBox,
  syncDraft,
  wordsToRestore,
} from "~/modules/yovlo/lib/reply-box";
import { useSendStates } from "~/modules/yovlo/lib/send-state";
import { isResting, isSlotBusy, sendStatus } from "~/modules/yovlo/lib/sends";
import { FLAVORS, storage } from "~/modules/yovlo/lib/storage";
import {
  YovloEvent,
  confirmDate,
  sentAs,
  trackEvent,
} from "~/modules/yovlo/lib/telemetry";
import { unsentReplies } from "~/modules/yovlo/lib/unsent";

import type { DateReadiness } from "~/modules/yovlo/lib/learn";
import type { DraftErrorKey } from "~/modules/yovlo/lib/llm";
import type { DraftRequest } from "~/modules/yovlo/lib/reply-box";
import type { BoxState, SendStatus } from "~/modules/yovlo/lib/sends";
import type {
  Conversation,
  Flavor,
  Outbox,
  SentAs,
} from "~/modules/yovlo/lib/storage";

/** Send = hand the text to the tinder tab (outbox), which opens the chat and sends. */
export const sendNow = async (
  c: Conversation,
  text: string,
  base?: string,
  /** A retry keeps the first try's label (the draft may have changed since). */
  as?: SentAs,
  plan?: Outbox["plan"],
) => {
  // Stamped at the tap, so a Pause tapped while this saves still cancels it.
  const at = Date.now();
  // One send in flight at a time: a second chat's Send waits its turn. The
  // background checks and reserves the slot in one step, before anything
  // else awaits, so two quick taps can't both pass.
  const queued = await outboxOp({
    kind: "enqueue",
    entry: {
      ...(plan && { plan }),
      id: crypto.randomUUID(),
      matchId: c.matchId,
      text,
      at,
      as: as ?? sentAs(c.draft, text, base),
    },
    now: at,
    learn: { draft: c.draft, base },
  });
  // The background also marked the text as the user's (never autopilot's)
  // and learned from the edit, in the same step.
  if (queued) openChat(c.matchId);
  return queued;
};

/** One chat: what was said, and YOVLO's reply to send. The rest is in "…". */
export const ChatScreen = ({
  matchId,
  write = false,
}: {
  matchId: string;
  /** Opened by "Write a reply": start on it, no second tap. */
  write?: boolean;
}) => {
  const { t } = useT();
  const conversations = useConversations();
  const found = conversations.find((c) => c.matchId === matchId);
  const [showsNotes, setShowsNotes] = useState(false);
  // A draft asked for outside the reply card. Lives here, not in the card,
  // which remounts after every look at the notes: one tap starts one draft.
  const wanted = useRef<Way | null>(write ? "auto" : null);
  const [, setTaps] = useState(0);
  const takeWanted = () => {
    const way = wanted.current;
    wanted.current = null;
    return way;
  };

  if (!found)
    return (
      <>
        <ScreenHeader title={t("chat.chat")} />
        {/* An empty list is still loading: say nothing yet. */}
        {conversations.length ? (
          <EmptyState icon={<Icons.MessageCircle />} text={t("chat.gone")} />
        ) : null}
      </>
    );
  const c = withTriage(found);

  if (showsNotes)
    return (
      <>
        <ScreenHeader
          title={`${t("chat.memory")}: ${c.name}`}
          onBack={() => setShowsNotes(false)}
        />
        <Memory c={c} />
      </>
    );

  return (
    <div className="flex min-h-[calc(100vh-0.75rem)] flex-col gap-3">
      <ScreenHeader
        title={
          <span className="flex min-w-0 items-center gap-2.5">
            <Avatar
              name={c.name}
              photo={c.photo}
              flagged={Boolean(c.flags?.length)}
              className="size-9"
            />
            <span className="flex min-w-0 flex-col items-start">
              {/* Its own direction, so a Latin name in the Arabic panel
                  (or the reverse) cuts at its end, not its start. */}
              <span dir="auto" className="max-w-full truncate leading-snug">
                {c.name}
              </span>
              {c.flags?.length ? (
                <span className="text-destructive max-w-full truncate text-xs leading-tight font-medium">
                  {flagText(c, t)}
                </span>
              ) : null}
              <AccountAge c={c} ids={conversations.map((x) => x.matchId)} />
            </span>
          </span>
        }
        right={
          <More
            c={c}
            onNotes={() => setShowsNotes(true)}
            onAsk={(way) => {
              wanted.current = way;
              setTaps((n) => n + 1);
            }}
          />
        }
      />
      <Thread c={c} takeWanted={takeWanted} />
    </div>
  );
};

const ITEM = "min-h-11 gap-3 rounded-xl px-3";

/** Everything that is not the reply. */
const More = ({
  c,
  onNotes,
  onAsk,
}: {
  c: Conversation;
  onNotes: () => void;
  onAsk: (way: Way) => void;
}) => {
  const { t } = useT();
  const { askWay } = useSettings();
  const all = useConversations();
  const best = useMemo(() => bestWay(c, all, askWay), [c, all, askWay]);
  // Nothing to ask before the first word, or where a scam is likely.
  const canAsk = c.messages.length > 0 && !c.flags?.length && !isStub(c);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            size="icon"
            variant="ghost"
            className="size-11 shrink-0"
            aria-label={t("chat.more")}
          />
        }
      >
        <Icons.Ellipsis />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60 rounded-2xl p-1.5">
        {canAsk
          ? CONTACT_WAYS.map((way) => {
              const Icon = WAY_ICON[way];
              return (
                <DropdownMenuItem
                  key={way}
                  className={ITEM}
                  onClick={() => onAsk(way)}
                >
                  <Icon />
                  <span className="flex min-w-0 flex-col">
                    {t(`ask.${way}`)}
                    {/* Only with a reason of its own. */}
                    {best.way === way && best.why !== "default" ? (
                      <span className="text-xs">
                        {t(`ask.why.${best.why}`, { name: c.name })}
                      </span>
                    ) : null}
                  </span>
                </DropdownMenuItem>
              );
            })
          : null}
        <DropdownMenuItem className={ITEM} onClick={onNotes}>
          <Icons.Brain /> {t("chat.memory")}
        </DropdownMenuItem>
        {c.photo ? (
          <DropdownMenuItem
            className={ITEM}
            title={t("check.photoDesc")}
            onClick={() => checkPhoto(c.photo!)}
          >
            <Icons.ScanSearch /> {t("check.photo")}
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem className={ITEM} onClick={() => openChat(c.matchId)}>
          <Icons.ExternalLink /> {t("common.openInTinder")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

/** How old their Tinder account is: fresh accounts are often fakes. */
const AccountAge = ({ c, ids }: { c: Conversation; ids: string[] }) => {
  const { t } = useT();
  const { locale } = useSettings();
  const created = accountCreated(c.matchId, ids);
  if (!created) return null;
  const days = ageInDays(created);
  const fresh = days < NEW_ACCOUNT_DAYS;

  return (
    <span
      className={cn(
        "flex items-start gap-1 text-xs leading-tight font-normal whitespace-normal",
        fresh ? "text-destructive font-medium" : "text-muted-foreground",
      )}
    >
      {fresh ? <Icons.TriangleAlert className="size-3.5 shrink-0" /> : null}
      {fresh
        ? t("check.fresh", { count: Math.max(days, 1) })
        : t("check.since", {
            when: new Date(created).toLocaleDateString(intlLocale(locale), {
              month: "short",
              year: "numeric",
            }),
          })}
    </span>
  );
};

/** Enough to answer well; the rest is one tap away, so the reply stays in view. */
const RECENT = 4;

const Thread = ({
  c,
  takeWanted,
}: {
  c: Conversation;
  takeWanted: () => Way | null;
}) => {
  const { t } = useT();
  const { actions } = useSettings();
  const flagged = Boolean(c.flags?.length);
  const stub = isStub(c);
  const confirmable = looksConfirmed(c) || c.date?.stage === "proposed";
  const readiness = dateReadiness(c);
  const [showsEarlier, setShowsEarlier] = useState(false);
  const thread = (
    c.messages.length ? c.messages : c.preview ? [c.preview] : []
  ).slice(-10);
  const recent = showsEarlier ? thread : thread.slice(-RECENT);

  return (
    <>
      {flagged ? (
        <Card className="border-destructive/40 bg-destructive/10 flex flex-col gap-2">
          <span className="text-destructive flex items-start gap-2 text-sm font-medium">
            <Icons.ShieldAlert className="mt-0.5 size-4 shrink-0" />
            <span className="min-w-0 break-words">{flagText(c, t)}</span>
          </span>
          <span className="text-muted-foreground text-xs">
            {t("chat.scamTip")}
          </span>
          <Button
            size="sm"
            variant="outline"
            className="h-11 self-start"
            onClick={() =>
              void storage.updateConversation(c.matchId, (x) => ({
                ...x,
                safe: true,
                flags: undefined,
              }))
            }
          >
            <Icons.ShieldCheck /> {t("chat.safe")}
          </Button>
        </Card>
      ) : null}

      {recent.length < thread.length ? (
        <Button
          size="sm"
          variant="ghost"
          className="text-muted-foreground h-11 self-center"
          onClick={() => setShowsEarlier(true)}
        >
          {t("chat.earlier")}
        </Button>
      ) : null}
      <ol className="flex flex-col" aria-label={t("chat.chat")}>
        {recent.map((m, i, shown) => {
          // A run of one speaker reads as one block: tight inside the run,
          // a wider gap at a change, and the tail on the run's last bubble.
          const startsRun = shown[i - 1]?.role !== m.role;
          const endsRun = shown[i + 1]?.role !== m.role;
          return (
            <li
              key={i}
              className={cn(
                "max-w-[85%] min-w-0 rounded-3xl px-4 py-2.5 text-[0.9375rem] leading-relaxed break-words",
                i > 0 && (startsRun ? "mt-3" : "mt-0.5"),
                m.role === "me"
                  ? "bg-sent text-sent-foreground self-end"
                  : "bg-card shadow-soft self-start",
                endsRun &&
                  (m.role === "me" ? "rounded-ee-md" : "rounded-es-md"),
              )}
            >
              <span className="sr-only">
                {m.role === "me" ? t("common.you") : `${c.name}:`}{" "}
              </span>
              {/* Its own direction: the label above must not flip it. */}
              <span dir="auto" className="block whitespace-pre-line">
                {m.content}
              </span>
            </li>
          );
        })}
      </ol>
      {!c.messages.length && !c.preview ? (
        <p className="text-muted-foreground py-2 text-center text-xs text-balance">
          {t("chat.newMatch")}
        </p>
      ) : null}

      {stub ? (
        <Card className="flex flex-col gap-2">
          <span className="text-muted-foreground text-xs">
            {t("chat.stub")}
          </span>
          <Button onClick={() => openChat(c.matchId)}>
            <Icons.ExternalLink /> {t("common.openInTinder")}
          </Button>
        </Card>
      ) : null}

      {!stub && !flagged && confirmable ? (
        <Card className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Icons.CalendarCheck className="size-5 shrink-0" />
          <span className="min-w-32 flex-1 text-sm break-words">
            {t("chat.saidYes", { name: c.name })}
          </span>
          <Button
            size="sm"
            className="h-11 shrink-0"
            onClick={() => void confirmDate(c.matchId)}
          >
            {t("chat.confirm")}
          </Button>
        </Card>
      ) : null}
      {!stub &&
      !flagged &&
      !confirmable &&
      c.date?.stage !== "confirmed" &&
      c.messages.length ? (
        <AskOut c={c} readiness={readiness} />
      ) : null}

      {Object.values(actions).some((a) => a === "auto") && !flagged ? (
        <SwitchRow
          id="handle-chat"
          label={t("chat.handle")}
          desc={t("chat.handleDesc")}
          checked={!c.excluded}
          onCheckedChange={(on) =>
            void storage.updateConversation(c.matchId, (x) => ({
              ...x,
              excluded: !on,
            }))
          }
        />
      ) : null}
      {stub || flagged ? null : <Suggestion c={c} takeWanted={takeWanted} />}
    </>
  );
};

/** The button just pressed may be gone: the keyboard goes on from here. */
const keepFocus = (node: HTMLElement | null) => {
  if (node && document.activeElement === document.body)
    node.focus({ preventScroll: true });
};

/** What the words in a message box are: a draft, on their way, or sent. */
export const BoxLabel = ({
  state,
  isInvite,
}: {
  state: BoxState;
  isInvite: boolean;
}) => {
  const { t } = useT();
  if (state === "draft")
    return (
      <>
        <Icons.Pencil aria-hidden className="size-4 shrink-0" />
        {t(isInvite ? "plan.invitationUnsent" : "chat.draftUnsent")}
      </>
    );
  if (state === "sending")
    return (
      <>
        <Icons.Loader2 aria-hidden className="size-4 shrink-0 animate-spin" />
        {t("chat.status.sending")}
      </>
    );
  if (state === "sent")
    return (
      <>
        <Icons.Check aria-hidden className="size-4 shrink-0" />
        {t("chat.status.sent")}
      </>
    );
  // Unsure: the message on top of the panel says so, and how to check.
  return t("chat.yourMessage");
};

/** After Send: sending, then sent, may have sent, or not sent (icon + text). */
const SendState = ({
  c,
  status,
  outbox,
  isShown,
}: {
  c: Conversation;
  status: SendStatus;
  outbox: Outbox | null;
  /** The box's own label already shows it: only read out here. */
  isShown: boolean;
}) => {
  const { t } = useT();
  const nav = useNav();
  if (!status || status === "unsure") return null;
  return (
    <p
      role="status"
      className={cn(
        isShown ? "sr-only" : "flex items-center gap-1.5 text-xs",
        status === "failed"
          ? "text-destructive"
          : status === "sent"
            ? "text-success"
            : "text-muted-foreground",
      )}
    >
      {status === "sending" ? (
        <Icons.Loader2 className="size-3.5 animate-spin" />
      ) : status === "sent" ? (
        <Icons.Check className="yovlo-pop size-3.5" />
      ) : (
        <Icons.CircleAlert className="size-3.5" />
      )}
      {t(`chat.status.${status}`)}
      {/* Retry is the user's tap only, and only when nothing was submitted
          (or Tinder refused it): an unsure send may have landed, so it gets
          no one-tap resend, only the pointer to check Tinder first. */}
      {status === "failed" && outbox?.matchId === c.matchId ? (
        <Button
          size="sm"
          variant="outline"
          className="ms-auto h-8"
          onClick={() =>
            outbox.plan
              ? nav.open({
                  screen: "plan",
                  matchId: c.matchId,
                  retry: outbox,
                })
              : void sendNow(c, outbox.text, undefined, outbox.as)
          }
        >
          <Icons.RotateCcw /> {outbox.plan ? t("plan.edit") : t("chat.retry")}
        </Button>
      ) : null}
    </p>
  );
};

/** YOVLO's next message: edit, redo, reject, or send. */
const Suggestion = ({
  c,
  takeWanted,
}: {
  c: Conversation;
  /** The draft asked for outside this card, once. */
  takeWanted: () => Way | null;
}) => {
  const { t } = useT();
  const settings = useSettings();
  const { tone } = settings;
  // The user asked for the next draft: it may replace what the box shows.
  const [asked, setAsked] = useState<DraftRequest | null>(null);
  const [busy, setBusy] = useState(false);
  // After a send: the box again, instead of who is next.
  const [writesMore, setWritesMore] = useState(false);
  // Stop, or a newer request: what comes back later is not shown.
  const run = useRef(0);
  const [failed, setFailed] = useState<DraftErrorKey | null>(null);
  // This chat's mood: starts at the user's default, one tap to re-draft.
  const [picked, setFlavor] = useState<Flavor | null>(null);
  const flavor = picked ?? tone;
  // What the user left here (Notes, Back, another chat) comes first.
  const [opened] = useState(() => {
    const left = unsentReplies.get(c.matchId);
    return {
      ...openBox(c.draft, left),
      previous: left?.previous,
      sent: left?.sent,
    };
  });
  const [text, setText] = useState(opened.text);
  // The option the user started from, so edits are learned against it.
  const [base, setBase] = useState(opened.base);
  const [synced, setSynced] = useState(c.draft?.text);
  // This chat's message that is out: its words stay until the thread moves on.
  const [sent, setSent] = useState(opened.sent);
  // What left from here and is now in the chat: who is next stays on screen.
  const [arrived, setArrived] = useState<string>();
  // The request this box has already answered: each one replaces once.
  const [spent, setSpent] = useState<DraftRequest | null>(null);
  // The user's own words, when a draft or an option took their place.
  const [previous, setPrevious] = useState(opened.previous);
  // Counts replacements (not typing); its parity picks the fade's keyframe name.
  const [swaps, setSwaps] = useState(0);
  const box = useRef<HTMLTextAreaElement>(null);
  const states = useSendStates();
  const words = states.words(c);
  // A new draft replaces what's in the box, unless it arrived by itself
  // (auto-drafted) while the user was editing: their words stay.
  if (sent && states.hasEnded(sent, c)) {
    const next = afterArrival({ text, base, previous }, sent, c.draft?.text);
    setSent(undefined);
    setArrived(sent.text);
    setText(next.text);
    setBase(next.base);
    setPrevious(next.previous);
  } else if (words && words.at !== sent?.at) {
    // Sent here, in another panel or by Autopilot: that is what the box is
    // about, unless the user is writing something else.
    const isOther =
      isEdit({ text, base }) && !(sent && isSameText(text, sent.text));
    setSent(words);
    if (!isOther && !isSameText(text, words.text)) {
      setText(words.text);
      // An option is a suggestion; anything else is the user's own.
      setBase(c.draft?.options?.find((option) => option === words.text));
    }
  } else if (synced !== c.draft?.text) {
    const next = syncDraft(
      { text, base, spent },
      { next: c.draft?.text, request: asked },
    );
    setSynced(c.draft?.text);
    // A draft is here: why the last try failed no longer matters.
    if (c.draft) setFailed(null);
    if (next.text !== text) {
      setSwaps((n) => n + 1);
      setPrevious(wordsToRestore({ text, base }, previous));
    }
    setText(next.text);
    setBase(next.base);
    setSpent(next.spent);
  }
  // Keep unsent words for when the user comes back to this chat.
  useEffect(() => {
    const unsent = text !== c.draft?.text;
    unsentReplies.set(
      c.matchId,
      (unsent && text.trim()) || previous || sent
        ? { text, base, previous, sent }
        : undefined,
    );
  }, [c.matchId, c.draft?.text, text, base, previous, sent]);
  const options = c.draft?.options ?? [];

  const draft = async ({
    mood = picked,
    way = "auto",
  }: { mood?: Flavor | null; way?: Way } = {}) => {
    const mine = ++run.current;
    setBusy(true);
    setAsked({ way });
    setFailed(null);
    try {
      const result = await draftFor(
        c,
        way,
        undefined,
        true,
        // None picked: the saved default, read when drafting.
        mood ?? undefined,
      );
      if (run.current !== mine) return;
      if (result.text)
        await storage.setDraft(
          c.matchId,
          result.text,
          c.messages.length,
          result.kind,
          result.options,
        );
      else setFailed(draftErrorKey(result.error));
      // Nothing new will show: the request is over.
      if (!result.text || result.text === c.draft?.text) setAsked(null);
    } catch (error) {
      if (run.current === mine) setAsked(null);
      throw error;
    } finally {
      if (run.current === mine) setBusy(false);
    }
  };
  const stop = () => {
    run.current += 1;
    setAsked(null);
    setBusy(false);
    box.current?.focus();
  };

  // "Write a reply" or "Ask number" was the tap: start on it, once.
  useEffect(() => {
    const start = setTimeout(() => {
      const way = takeWanted();
      if (!way || (way === "auto" && (c.draft || text.trim()))) return;
      void draft({ way });
    });
    return () => clearTimeout(start);
  });

  const { log } = states;
  const { outbox } = log;
  const inSlot = useConversations().find((x) => x.matchId === outbox?.matchId);
  const pending = isSlotBusy(log, inSlot);
  const justSent = isResting(log, c, "panel");
  const status = sendStatus(outbox, log.activity, c);
  const state = states.box(c, text);
  // Words that are out, or may be, are never one tap from going out again.
  const canSend = state === "draft" && !justSent && !busy && !pending;
  // One path for the button and Ctrl/Cmd+Enter, so both mark the text as sent.
  const send = () => {
    setWritesMore(false);
    return sendNow(c, text.trim(), base);
  };

  // Nothing to send, and nobody known to write it.
  const { need, canTry } = useAiNeed();
  const needsAi = useNeedsAi(failed);
  const isStuck = need !== null && !busy && !c.draft && !text.trim();
  // The switch, its consent text and Write need the room.
  const isTight = isStuck && need === "cloudOff" && canTry;

  // One tree with or without a draft, so one that arrives while the user is
  // typing never remounts the box (and drops their focus).
  const kind = c.draft?.kind;
  const writeLabel = busy
    ? t(c.messages.length ? "chat.reading" : "chat.writing", { name: c.name })
    : c.messages.length
      ? t("chat.write")
      : t("chat.writeOpener");

  // Until they answer: then the box is back, for the next reply.
  const last = c.messages.at(-1);
  const hasArrived =
    arrived !== undefined &&
    !text.trim() &&
    last?.role === "me" &&
    isSameText(last.content, arrived);
  if ((state === "sent" || hasArrived) && !writesMore)
    return (
      <SentTo
        c={c}
        text={hasArrived ? arrived : text}
        onWriteMore={() => setWritesMore(true)}
      />
    );

  return (
    <>
      <SendState
        c={c}
        status={status}
        outbox={outbox}
        isShown={status === state}
      />
      <Card
        className={cn(
          // To the edges and the bottom: the one place to act.
          "shadow-float -mx-4 mt-auto flex flex-col rounded-t-4xl rounded-b-none p-5",
          isTight ? "gap-1.5" : "gap-3",
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-x-2">
          <h2
            id={`state-${c.matchId}`}
            className="flex items-center gap-1.5 text-sm font-semibold"
          >
            <BoxLabel state={state} isInvite={kind === "date"} />
          </h2>
          <Select
            value={flavor}
            items={FLAVORS.map((f) => ({
              value: f,
              label: t(`style.${f}`),
            }))}
            onValueChange={(v) => {
              if (!v) return;
              setFlavor(v);
              // With no draft yet, picking a mood only sets it for the first one.
              if (c.draft) void draft({ mood: v });
            }}
          >
            <SelectTrigger
              size="sm"
              className={cn(
                HIT,
                "bg-muted dark:bg-muted h-9 w-auto gap-1 rounded-full border-0 px-3 text-xs font-medium shadow-none",
              )}
              aria-label={t("style.flavor")}
              title={t("style.flavor")}
              disabled={busy}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {FLAVORS.map((f) => (
                <SelectItem key={f} value={f}>
                  {t(`style.${f}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <textarea
          ref={box}
          dir="auto"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && canSend) {
              e.preventDefault();
              void send();
            }
          }}
          rows={isTight ? 1 : 2}
          aria-label={c.draft ? t("chat.suggested") : t("chat.yourMessage")}
          placeholder={t("chat.typeOwn")}
          aria-busy={busy}
          aria-describedby={`state-${c.matchId} send-note-${c.matchId}`}
          className={cn(
            "focus-visible:ring-ring/50 [field-sizing:content] max-h-48 w-full resize-none rounded-3xl rounded-ee-lg border px-4 text-lg leading-snug font-medium transition-opacity outline-none focus-visible:ring-[3px]",
            isTight ? "min-h-11 py-2" : "min-h-16 py-3",
            state === "draft"
              ? "border-draft-edge bg-draft text-draft-foreground"
              : "border-input placeholder:text-muted-foreground bg-transparent",
            busy && "opacity-50",
            swaps > 0 && (swaps % 2 ? "yovlo-swap-a" : "yovlo-swap-b"),
          )}
        />
        {options.length > 1 ? (
          <div
            role="group"
            aria-label={t("chat.options")}
            className={cn("flex gap-2", busy && "opacity-50")}
          >
            {options.map((option) => (
              <button
                key={option}
                type="button"
                dir="auto"
                aria-pressed={option === text}
                disabled={busy}
                onClick={() => {
                  if (option === text) return;
                  setPrevious(wordsToRestore({ text, base }, previous));
                  setText(option);
                  setSwaps((n) => n + 1);
                  setBase(option);
                }}
                className={cn(
                  "min-h-11 min-w-0 flex-1 truncate rounded-full border px-3 text-sm transition-colors",
                  option === text
                    ? "border-foreground font-semibold"
                    : "border-input text-muted-foreground hover:bg-muted",
                )}
              >
                {option}
              </button>
            ))}
          </div>
        ) : null}
        <DraftProblem
          failed={failed}
          hasNotice={isStuck}
          onReady={() => setFailed(null)}
        />
        {/* Only the user's own words need this: a replaced option is back in
          the list below. */}
        {previous && !c.draft?.options?.includes(previous.text) ? (
          <Button
            size="sm"
            variant="outline"
            className="h-11 self-start"
            onClick={() => {
              // Swaps, so words typed since then can come back too.
              setPrevious(wordsToRestore({ text, base }));
              setText(previous.text);
              setBase(previous.base);
              box.current?.focus();
            }}
          >
            <Icons.RotateCcw /> {t("chat.undoChoice")}
          </Button>
        ) : null}
        <div className="flex flex-col gap-1.5">
          {/* One main button: with nothing to send yet, it is the draft. */}
          {c.draft || text.trim() ? (
            <Button
              size="lg"
              className="h-auto min-h-13 whitespace-normal"
              disabled={!canSend}
              onClick={() => void send()}
            >
              <Icons.SendHorizontal className="rtl:rotate-180" />
              {kind === "date" ? t("chat.sendInvite") : t("chat.send")}
            </Button>
          ) : isStuck ? (
            <AiNotice
              isAnswer={needsAi}
              onReady={() => setFailed(null)}
              tryWriting={{ label: writeLabel, onWrite: () => void draft() }}
            />
          ) : (
            <Button
              size="lg"
              className="h-auto min-h-13 whitespace-normal"
              disabled={busy}
              onClick={() => void draft()}
            >
              {busy ? (
                <Icons.Loader2 className="animate-spin" />
              ) : (
                <Icons.Sparkles />
              )}
              {writeLabel}
            </Button>
          )}
          <FreeDraftsLeft />
          <p
            id={`send-note-${c.matchId}`}
            // About Send, so only beside it.
            hidden={!c.draft && !text.trim()}
            className="text-muted-foreground text-center text-xs text-balance"
          >
            {/* Autopilot left this one to the user: say why. */}
            {!justSent && state === "draft" && waitsForPlan(c, settings) ? (
              <span className="text-foreground block">
                {t("chat.planWaits")}
              </span>
            ) : null}
            {justSent
              ? t("chat.justSent", { name: c.name })
              : t("chat.sendNote")}
          </p>
        </div>
        {busy ? (
          <Button
            variant="ghost"
            className="-mt-1 h-11 self-center"
            onClick={stop}
          >
            {t("chat.stop")}
          </Button>
        ) : c.draft || text.trim() ? (
          <div className="-mt-1 flex flex-wrap justify-around gap-x-1">
            <Button
              variant="ghost"
              className="h-11 px-2"
              onClick={() => void draft()}
            >
              <Icons.RefreshCw />
              {c.draft ? t("chat.redo") : writeLabel}
            </Button>
            {c.draft ? (
              <Button
                variant="ghost"
                className="h-11 px-2"
                onClick={() =>
                  void storage
                    .dislikeDraft(c.matchId, c.draft!.text)
                    .then(() => {
                      trackEvent(YovloEvent.NOT_LIKE_ME);
                      return draft();
                    })
                }
              >
                <Icons.ThumbsDown /> {t("chat.dislike")}
              </Button>
            ) : null}
          </div>
        ) : null}
      </Card>
    </>
  );
};

/** It went out: who is next, or back. */
const SentTo = ({
  c,
  text,
  onWriteMore,
}: {
  c: Conversation;
  text: string;
  onWriteMore: () => void;
}) => {
  const { t } = useT();
  const nav = useNav();
  const { next, yours } = useInbox();
  const hasProfile = useProfile() !== null;
  const { log } = useSendStates();
  const move = next?.conversation.matchId === c.matchId ? null : next;
  const isFirst = log.activity.filter((a) => a.via === "panel").length === 1;

  return (
    <div
      ref={keepFocus}
      tabIndex={-1}
      className="mt-auto flex flex-col gap-4 pb-4 outline-none"
    >
      <div className="flex flex-col items-center gap-3 py-4 text-center">
        <span className="bg-success text-success-foreground yovlo-pop flex size-16 items-center justify-center rounded-full">
          <Icons.Check aria-hidden className="size-8" />
        </span>
        <h2
          role="status"
          className="text-3xl leading-tight font-extrabold tracking-tight wrap-anywhere rtl:tracking-normal"
        >
          {t("chat.sentTo", { name: c.name })}
        </h2>
        {/* Until Tinder's own copy shows up in the chat above. */}
        {isSameText(c.messages.at(-1)?.content ?? "", text) ? null : (
          <p
            dir="auto"
            className="bg-sent text-sent-foreground max-w-[85%] rounded-3xl rounded-ee-md px-4 py-2.5 text-start text-[0.9375rem] leading-relaxed wrap-anywhere whitespace-pre-line"
          >
            {text}
          </p>
        )}
      </div>
      {move ? (
        <Section title={t("chat.next")}>
          <NextMove key={move.conversation.matchId} move={move} />
        </Section>
      ) : isFirst && !hasProfile ? (
        // Once it has shown its worth: drafts that sound more like them.
        <Card className="flex flex-col gap-3 p-5">
          <span className="flex flex-col gap-1">
            <span className="font-bold">{t("onb.import.title")}</span>
            <span className="text-muted-foreground text-sm">
              {t("onb.import.desc")}
            </span>
          </span>
          <Button variant="outline" size="lg" onClick={openTinderProfile}>
            {t("onb.import.cta")}
          </Button>
        </Card>
      ) : null}
      <div className="flex flex-col gap-1">
        <Button
          size="lg"
          variant={move || yours.length ? "ghost" : "default"}
          className="min-h-13"
          onClick={() => nav.go("chats")}
        >
          {t("chat.backToChats")}
        </Button>
        <Button variant="ghost" className="h-11" onClick={onWriteMore}>
          {t("chat.writeMore", { name: c.name })}
        </Button>
      </div>
    </div>
  );
};

/** What YOVLO knows about this match (AI summary, made on demand). */
const Memory = ({ c }: { c: Conversation }) => {
  const { t } = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<DraftErrorKey | "unreadable" | null>(null);
  const { freeDrafts } = useAiNeed();
  const insight = c.insight;
  const canLearn = c.messages.some((m) => m.role === "them");

  const learn = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await generateInsight(c);
      if ("error" in result)
        setError(
          result.error === "noAi" ? draftErrorKey(result.code) : result.error,
        );
      else
        await storage.updateConversation(c.matchId, (x) => ({
          ...x,
          insight: result.insight,
        }));
    } finally {
      setBusy(false);
    }
  };

  const problem =
    error === "unreadable" ? (
      <span role="alert" className="text-destructive text-xs">
        {t("memory.unreadable")}
      </span>
    ) : error && freeDrafts !== null ? (
      <span role="alert" className="text-muted-foreground text-xs">
        {t("ai.byHand")}
      </span>
    ) : (
      <DraftProblem failed={error} onReady={() => setError(null)} />
    );

  if (!insight) {
    return (
      <EmptyState
        icon={<Icons.Brain />}
        text={
          canLearn
            ? t("memory.none", { name: c.name })
            : t("memory.tooEarly", { name: c.name })
        }
        action={
          canLearn ? (
            <div className="flex max-w-full flex-col items-center gap-2">
              <Button
                size="sm"
                className="h-auto min-h-11 max-w-full py-2 whitespace-normal"
                disabled={busy}
                onClick={() => void learn()}
              >
                {busy ? (
                  <Icons.Loader2 className="animate-spin" />
                ) : (
                  <Icons.Brain />
                )}
                {t("memory.learn", { name: c.name })}
              </Button>
              {problem}
            </div>
          ) : undefined
        }
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {/* The AI's words may not be in the panel's language: each line
          finds its own direction. */}
      <Card className="flex flex-col gap-1.5">
        <p dir="auto" className="text-sm leading-relaxed break-words">
          {insight.summary}
        </p>
        {insight.vibe ? (
          <p dir="auto" className="text-muted-foreground text-xs break-words">
            {insight.vibe}
          </p>
        ) : null}
      </Card>
      {insight.interests.length ? (
        <Section title={t("memory.interests")}>
          <div className="flex flex-wrap gap-1.5">
            {insight.interests.map((i) => (
              <Badge
                key={i}
                variant="secondary"
                dir="auto"
                className="h-auto max-w-full shrink py-1 text-start break-words whitespace-normal"
              >
                {i}
              </Badge>
            ))}
          </div>
        </Section>
      ) : null}
      {insight.dateIdeas.length ? (
        <Section title={t("memory.dateIdeas")}>
          <Card className="py-1">
            <ul className="divide-border flex flex-col divide-y text-sm">
              {insight.dateIdeas.map((d) => (
                <li key={d} className="flex items-start gap-2 py-2">
                  <Icons.CalendarHeart
                    aria-hidden
                    className="text-primary mt-0.5 size-4 shrink-0"
                  />
                  <span dir="auto" className="min-w-0 flex-1 break-words">
                    {d}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        </Section>
      ) : null}
      {insight.redFlags.length ? (
        <Section title={t("memory.redFlags")}>
          <Card className="border-destructive/40 py-1">
            <ul className="divide-border flex flex-col divide-y text-sm">
              {insight.redFlags.map((d) => (
                <li key={d} className="flex items-start gap-2 py-2">
                  <Icons.TriangleAlert
                    aria-hidden
                    className="text-destructive mt-0.5 size-4 shrink-0"
                  />
                  <span dir="auto" className="min-w-0 flex-1 break-words">
                    {d}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        </Section>
      ) : null}
      <Button
        variant="ghost"
        size="sm"
        className="text-muted-foreground h-11 self-center"
        disabled={busy}
        onClick={() => void learn()}
      >
        <Icons.RefreshCw className={cn(busy && "animate-spin")} />
        {t("memory.refresh")}
      </Button>
      {problem}
    </div>
  );
};

/** What a draft can be asked to do; a date opens the planner instead. */
const CONTACT_WAYS = ["number", "snapchat", "instagram"] as const;
type Way = "auto" | (typeof CONTACT_WAYS)[number];

const WAY_ICON = {
  number: Icons.Phone,
  snapchat: Icons.Ghost,
  instagram: Icons.Camera,
} as const;

/** The next step after a good chat: opens the planner. */
const AskOut = ({
  c,
  readiness,
}: {
  c: Conversation;
  readiness: DateReadiness;
}) => {
  const { t } = useT();
  const nav = useNav();
  const isReady = readiness === "ready";
  return (
    <div className="flex flex-col items-center gap-1 py-1">
      <Button
        variant="outline"
        className={cn(
          "h-auto min-h-11 rounded-full px-5 whitespace-normal",
          // A hint, not a pick: a stronger outline, no fill.
          isReady && "border-foreground border-2",
        )}
        onClick={() => nav.open({ screen: "plan", matchId: c.matchId })}
      >
        <Icons.CalendarHeart /> {t("chat.askOut", { name: c.name })}
      </Button>
      {isReady || isWait(readiness) ? (
        <span className="text-muted-foreground text-center text-xs text-balance">
          {isReady
            ? t("chat.dateReady")
            : t(`chat.dateWait.${readiness}`, { name: c.name })}
        </span>
      ) : null}
    </div>
  );
};

/** Not the moment to ask out, and the user should know why. */
type DateWait = "waiting" | "slow" | "oneSided" | "lowEnergy";

const isWait = (r: DateReadiness): r is DateWait =>
  r === "waiting" || r === "slow" || r === "oneSided" || r === "lowEnergy";
