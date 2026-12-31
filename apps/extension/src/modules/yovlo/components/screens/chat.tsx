import { useEffect, useMemo, useRef, useState } from "react";

import { intlLocale } from "@workspace/shared/utils";
import { cn } from "@workspace/ui";
import { Badge } from "@workspace/ui-web/badge";
import { Button } from "@workspace/ui-web/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@workspace/ui-web/dropdown-menu";
import { Icons } from "@workspace/ui-web/icons";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupTextarea,
} from "@workspace/ui-web/input-group";

import { chatAccents } from "~/modules/yovlo/components/panel/accents";
import {
  AiNotice,
  ChatAi,
  DraftProblem,
  FreeDraftsLeft,
  useNeedsAi,
} from "~/modules/yovlo/components/panel/ai-notice";
import {
  Avatar,
  Card,
  EmptyState,
  ScreenHeader,
  Section,
  flagText,
  useNav,
} from "~/modules/yovlo/components/panel/kit";
import { PauseButton } from "~/modules/yovlo/components/panel/pause";
import { Remembers } from "~/modules/yovlo/components/panel/remembers";
import {
  checkPhoto,
  openChat,
  openTinderProfile,
} from "~/modules/yovlo/components/panel/shared";
import { moveDetail, useInbox } from "~/modules/yovlo/components/screens/chats";
import { draftFor, generateInsight } from "~/modules/yovlo/lib/ai";
import { useAiNeed } from "~/modules/yovlo/lib/ai-need";
import { withTriage } from "~/modules/yovlo/lib/analyze";
import { bestWay } from "~/modules/yovlo/lib/ask";
import {
  isStub,
  waitsForCare,
  waitsForPlan,
} from "~/modules/yovlo/lib/auto-draft";
import { isSameMemory, knownOf, withNotes } from "~/modules/yovlo/lib/facts";
import {
  NEW_ACCOUNT_DAYS,
  accountCreated,
  ageInDays,
} from "~/modules/yovlo/lib/fake";
import { isGif } from "~/modules/yovlo/lib/gif";
import {
  useAutomation,
  useConversations,
  useProfile,
  useSettings,
  useT,
} from "~/modules/yovlo/lib/hooks";
import { looksConfirmed } from "~/modules/yovlo/lib/learn";
import { draftErrorKey } from "~/modules/yovlo/lib/llm";
import { outboxOp } from "~/modules/yovlo/lib/outbox";
import {
  afterArrival,
  isEdit,
  isSameText,
  openBox,
  pastFor,
  syncDraft,
  versionsOf,
  wordsToRestore,
} from "~/modules/yovlo/lib/reply-box";
import { useSendStates } from "~/modules/yovlo/lib/send-state";
import { isResting, isSlotBusy, sendStatus } from "~/modules/yovlo/lib/sends";
import { nextStep } from "~/modules/yovlo/lib/stage";
import { FLAVORS, storage } from "~/modules/yovlo/lib/storage";
import {
  YovloEvent,
  confirmDate,
  sentAs,
  setPaused,
  trackEvent,
} from "~/modules/yovlo/lib/telemetry";
import { unsentReplies } from "~/modules/yovlo/lib/unsent";
import { yourTurn } from "~/modules/yovlo/lib/your-turn";

import type { ReactNode } from "react";
import type { DraftMode } from "~/modules/yovlo/lib/ai";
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

/** The reply to one chat. The chat itself is in Tinder, beside it. */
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
  const wanted = useRef<Wanted | null>(write ? "auto" : null);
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
  const isScam = Boolean(c.flags?.length);
  const ids = conversations.map((x) => x.matchId);

  if (showsNotes)
    return (
      <>
        <ScreenHeader
          title={`${t("chat.memory")}: ${c.name}`}
          onBack={() => setShowsNotes(false)}
        />
        <AccountAge c={c} ids={ids} />
        <ChatAi c={c}>
          <Memory c={c} />
        </ChatAi>
      </>
    );

  return (
    <div className="flex flex-1 flex-col gap-3">
      <ScreenHeader
        // Beside Send, unless there is nothing to send here.
        hasResume={!isScam && !isStub(c)}
        heading={<Person c={c} />}
        right={
          <More
            c={c}
            onNotes={() => setShowsNotes(true)}
            onDislike={() => {
              wanted.current = "dislike";
              setTaps((n) => n + 1);
            }}
          />
        }
      />
      {isScam ? (
        <p className="text-destructive px-1 text-sm font-medium">
          {flagText(c, t)}
        </p>
      ) : null}
      <AccountAge c={c} ids={ids} isWarning />
      <Remembers key={c.matchId} c={c} />
      {/* The reply stays at the thumb, whatever is known above it. */}
      <div className="flex-1" />
      <ChatAi c={c}>
        <Thread c={c} takeWanted={takeWanted} />
      </ChatAi>
    </div>
  );
};

/** Who this is about, and what the next reply is for. */
const Person = ({ c }: { c: Conversation }) => {
  const { t } = useT();
  const step = isStub(c) ? null : nextStep(c);
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2.5">
      <Avatar
        name={c.name}
        photo={c.photo}
        flagged={Boolean(c.flags?.length)}
        className="size-9"
      />
      <div className="min-w-0 flex-1">
        <h1
          // Its own direction, so a Latin name in the Arabic panel (or the
          // reverse) cuts at its end, not its start.
          dir="auto"
          className="truncate text-lg leading-snug font-bold tracking-tight rtl:text-right rtl:tracking-normal"
        >
          {c.name}
        </h1>
        {step ? (
          <p className="text-muted-foreground text-sm leading-tight text-balance">
            {t("chat.nextStep", { step: t(`chat.step.${step}`) })}
          </p>
        ) : null}
      </div>
    </div>
  );
};

const ITEM = "min-h-11 gap-3 rounded-[14px] px-3";

/** Everything that is not the reply. */
const More = ({
  c,
  onNotes,
  onDislike,
}: {
  c: Conversation;
  onNotes: () => void;
  onDislike: () => void;
}) => {
  const { t } = useT();
  const { actions } = useSettings();
  const isScam = Boolean(c.flags?.length);
  // Automatic likes have nothing to do with this chat.
  const sendsAlone = [actions.chat, actions.followUp, actions.askOut].includes(
    "auto",
  );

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
        {c.draft && !isScam ? (
          <DropdownMenuItem className={ITEM} onClick={onDislike}>
            <Icons.ThumbsDown /> {t("chat.dislike")}
          </DropdownMenuItem>
        ) : null}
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
        {isScam && !c.flags?.includes("underage") ? (
          <DropdownMenuItem
            className={ITEM}
            onClick={() =>
              void storage.updateConversation(c.matchId, (x) => ({
                ...x,
                safe: true,
                flags: undefined,
              }))
            }
          >
            <Icons.ShieldCheck /> {t("chat.safe")}
          </DropdownMenuItem>
        ) : null}
        {sendsAlone && !isScam ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuCheckboxItem
              className={ITEM}
              checked={!c.excluded}
              onCheckedChange={(on) =>
                void storage.updateConversation(c.matchId, (x) => ({
                  ...x,
                  excluded: !on,
                }))
              }
            >
              <Icons.Zap /> {t("chat.autoHere")}
            </DropdownMenuCheckboxItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

/** All that can be asked for in a chat: a date, or a way out of Tinder. */
const Ask = ({
  c,
  canPlan,
  onAsk,
}: {
  c: Conversation;
  /** No date is waiting for an answer here, or set. */
  canPlan: boolean;
  onAsk: (way: Way) => void;
}) => {
  const { t } = useT();
  const nav = useNav();
  const { askWay } = useSettings();
  const all = useConversations();
  const best = useMemo(() => bestWay(c, all, askWay), [c, all, askWay]);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="secondary"
            className="h-auto min-h-13 shrink-0 rounded-full px-5"
          />
        }
      >
        {t("chat.ask")} <Icons.ChevronDown />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        side="top"
        className="w-56 rounded-2xl p-1.5"
      >
        {canPlan ? (
          <DropdownMenuItem
            className={ITEM}
            onClick={() => nav.open({ screen: "plan", matchId: c.matchId })}
          >
            <Icons.CalendarHeart /> {t("chat.askOut")}
          </DropdownMenuItem>
        ) : null}
        {CONTACT_WAYS.map((way) => {
          const Icon = WAY_ICON[way];
          return (
            <DropdownMenuItem
              key={way}
              className={ITEM}
              onClick={() => onAsk(way)}
            >
              <Icon />
              <span className="flex min-w-0 flex-col">
                {t(`ask.short.${way}`)}
                {/* Only with a reason of its own. */}
                {best.way === way && best.why !== "default" ? (
                  <span className="text-xs">
                    {t(`ask.why.${best.why}`, { name: c.name })}
                  </span>
                ) : null}
              </span>
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

/** How old their Tinder account is: fresh accounts are often fakes. */
const AccountAge = ({
  c,
  ids,
  isWarning = false,
}: {
  c: Conversation;
  ids: string[];
  /** Only when it is a reason to be careful. */
  isWarning?: boolean;
}) => {
  const { t } = useT();
  const { locale } = useSettings();
  const created = accountCreated(c.matchId, ids);
  if (!created) return null;
  const days = ageInDays(created);
  const fresh = days < NEW_ACCOUNT_DAYS;
  if (isWarning && !fresh) return null;

  return (
    <span
      className={cn(
        "flex items-start gap-1 px-1 text-sm leading-tight",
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

const Thread = ({
  c,
  takeWanted,
}: {
  c: Conversation;
  takeWanted: () => Wanted | null;
}) => {
  const { t } = useT();
  const flagged = Boolean(c.flags?.length);
  const stub = isStub(c);
  const [saidNotYet, setSaidNotYet] = useState(false);
  const confirmable =
    !saidNotYet && (looksConfirmed(c) || c.date?.stage === "proposed");
  const last = c.messages.at(-1) ?? c.preview;
  const isMine = last?.role === "me";

  return (
    // A short panel keeps the whole reply above the buttons.
    <div className="flex flex-col gap-3 [@media(max-height:619px)]:gap-2">
      {/* Enough to know what to answer; the rest is in Tinder. */}
      {last ? (
        <p
          dir="auto"
          className={cn(
            BUBBLE,
            isMine
              ? "bg-sent text-sent-foreground self-end rounded-ee-md"
              : "bg-card shadow-soft self-start rounded-es-md",
          )}
        >
          {isMine ? <span className="sr-only">{t("common.you")} </span> : null}
          {/* Cut inside the padding, or half a line shows under the dots. */}
          <span className="line-clamp-6 [@media(max-height:619px)]:line-clamp-2">
            {isGif(last) ? t("chat.gif") : last.content}
          </span>
        </p>
      ) : (
        <p className="text-muted-foreground text-center text-sm">
          {t("chat.newMatch")}
        </p>
      )}

      {!stub && !flagged && confirmable ? (
        <Card className="flex flex-col gap-3">
          <span className="text-sm font-semibold break-words">
            {t("chat.saidYes", { name: c.name })}
          </span>
          <span className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              className="h-auto min-h-11 flex-1 whitespace-normal"
              onClick={() => setSaidNotYet(true)}
            >
              {t("chat.notYet")}
            </Button>
            <Button
              className="h-auto min-h-11 flex-1 whitespace-normal"
              onClick={() => void confirmDate(c.matchId)}
            >
              {t("chat.confirm")}
            </Button>
          </span>
        </Card>
      ) : null}

      {stub || flagged ? (
        <>
          <p
            className={cn(
              "text-sm",
              flagged && "text-destructive flex items-start gap-2 font-medium",
            )}
          >
            {flagged ? (
              <Icons.TriangleAlert className="mt-0.5 size-4 shrink-0" />
            ) : null}
            {t(
              c.flags?.includes("underage")
                ? "chat.underageTip"
                : flagged
                  ? "chat.scamTip"
                  : "chat.stub",
            )}
          </p>
          <Foot>
            <Button
              variant={flagged ? "outline" : "default"}
              className={MAIN}
              onClick={() => openChat(c.matchId)}
            >
              <Icons.ExternalLink /> {t("common.openInTinder")}
            </Button>
          </Foot>
        </>
      ) : (
        <Suggestion
          c={c}
          takeWanted={takeWanted}
          canPlan={!confirmable && c.date?.stage !== "confirmed"}
        />
      )}
    </div>
  );
};

/** One message, theirs or sent: the draft below stays the biggest thing. */
const BUBBLE =
  "max-w-[85%] rounded-3xl px-4 py-3 text-start text-base leading-normal wrap-anywhere whitespace-pre-line";

const MAIN = "h-auto min-h-13 min-w-0 flex-1 rounded-full whitespace-normal";

/** The one place to act, always in reach. */
const Foot = ({ children }: { children: ReactNode }) => (
  <div className="bg-background sticky bottom-0 z-10 -mx-4 flex gap-2 px-4 pt-2 pb-4">
    {children}
  </div>
);

/** Send waits here until Resume. */
const PausedLine = ({ hasResume }: { hasResume: boolean }) => {
  const { t } = useT();
  return (
    <div className="bg-muted flex flex-wrap items-center gap-2 rounded-2xl px-4 py-2 text-sm">
      <p role="status" className="min-w-40 flex-1">
        <strong>{t("status.paused")}.</strong> {t("status.pausedLine")}
      </p>
      {hasResume ? <PauseButton from="chats" /> : null}
    </div>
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

/** YOVLO's next message, where it will stand: edit, swap, or send. */
const Suggestion = ({
  c,
  takeWanted,
  canPlan,
}: {
  c: Conversation;
  /** What was asked for outside this box, once. */
  takeWanted: () => Wanted | null;
  canPlan: boolean;
}) => {
  const { t } = useT();
  const settings = useSettings();
  const { tone } = settings;
  const { paused } = useAutomation();
  // The user asked for the next draft: it may replace what the box shows.
  const [asked, setAsked] = useState<DraftRequest | null>(null);
  const [busy, setBusy] = useState(false);
  // On their turn: the box again, instead of who is next.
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
  // An invitation that gave way to a reply, or the other way round: they are
  // never mixed in the versions. Good until the chat moves on.
  const [replaced, setReplaced] = useState<{
    draft: NonNullable<Conversation["draft"]>;
    messages: number;
  } | null>(null);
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
      setBase(versionsOf(c.draft).find((v) => v === words.text));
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
  const versions = versionsOf(c.draft);
  // Where the words in the box came from; the user's own start at the draft.
  const shown = [base ?? text, c.draft?.text ?? ""]
    .map((v) => versions.indexOf(v))
    .find((at) => at >= 0);

  const draft = async ({
    mood = picked,
    way = "auto",
    rejected,
    chat = c,
  }: {
    mood?: Flavor | null;
    way?: DraftMode;
    rejected?: string;
    /** With what was just changed here, before it is back from storage. */
    chat?: Conversation;
  } = {}) => {
    const mine = ++run.current;
    // On their turn too, the box stays when this is stopped or fails.
    if (c.messages.at(-1)?.role === "me") setWritesMore(true);
    setBusy(true);
    setAsked({ way });
    setFailed(null);
    try {
      const result = await draftFor(
        chat,
        way,
        undefined,
        true,
        // None picked: the saved default, read when drafting.
        mood ?? undefined,
      );
      if (run.current !== mine) return;
      const now = (await storage.getConversations()).find(
        (x) => x.matchId === c.matchId,
      );
      if (result.text && c.draft && !rejected && c.draft.kind !== result.kind)
        setReplaced({ draft: c.draft, messages: c.messages.length });
      if (result.text)
        await storage.setDraft(c.matchId, result.text, c.messages.length, {
          kind: result.kind,
          options: result.options,
          past: pastFor(result, c.draft, rejected),
          // It may name a fact that was removed meanwhile.
          why: isSameMemory(now, chat) ? result.why : undefined,
          need: result.need,
        });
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

  // Only the user's own words need this, and a draft of another kind: a
  // replaced version comes back with the arrows.
  const ownWords =
    previous && !versions.includes(previous.text) ? previous : null;
  const other =
    c.draft && replaced?.messages === c.messages.length ? replaced.draft : null;
  /** Swaps, so what took their place can come back too. */
  const undo = () => {
    box.current?.focus();
    if (ownWords) {
      setPrevious(wordsToRestore({ text, base }));
      setText(ownWords.text);
      setBase(ownWords.base);
    } else if (other && c.draft) {
      const { text: words, at: _at, ...rest } = other;
      setReplaced({ draft: c.draft, messages: c.messages.length });
      setAsked({ way: rest.kind ?? "auto" });
      void storage.setDraft(c.matchId, words, c.messages.length, rest);
    }
  };

  /** Another version of this draft: looking through them is free. */
  const show = (version: string) => {
    setPrevious(wordsToRestore({ text, base }, previous));
    setText(version);
    setSwaps((n) => n + 1);
    setBase(version);
  };
  const dislike = async () => {
    if (!c.draft) return;
    const rejected = versions[shown ?? 0] ?? c.draft.text;
    await storage.dislikeDraft(c.matchId, rejected);
    trackEvent(YovloEvent.NOT_LIKE_ME);
    await draft({ rejected, way: c.draft.kind });
  };

  const { need, canTry } = useAiNeed();
  // "Write a reply" or "Ask number" was the tap: start on it, once. With
  // nobody to write it, the chat says so and keeps the button.
  useEffect(() => {
    const start = setTimeout(() => {
      const way = takeWanted();
      if (!way || (way === "auto" && (need || c.draft || text.trim()))) return;
      void (way === "dislike" ? dislike() : draft({ way }));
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
  const needsAi = useNeedsAi(failed);
  const isStuck = need !== null && !busy && !c.draft && !text.trim();
  // The switch, its consent text and Write need the room.
  const isTight = isStuck && need === "cloudOff" && canTry;
  // Nothing to ask before the first word.
  const canAsk = c.messages.length > 0;
  // YOVLO drafts and sends nothing by itself here: say why.
  const why = yourTurn(c);
  const isAutomatic = settings.actions.chat !== "off";
  const waits = waitsForCare(c, settings)
    ? "careWaits"
    : waitsForPlan(c, settings)
      ? "planWaits"
      : null;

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
  const hasWords = Boolean(c.draft || text.trim());
  // True of the words it was written with: not of an edit or an older version.
  const reason =
    state === "draft" &&
    !busy &&
    c.draft?.why &&
    [c.draft.text, ...(c.draft.options ?? [])].includes(text)
      ? c.draft.why
      : null;
  const isSent = state === "sent" || hasArrived;
  // Quiet for days is the user's turn again: a nudge.
  const isTheirTurn =
    last?.role === "me" &&
    c.triage?.category !== "stale" &&
    !hasWords &&
    !previous &&
    (!status || status === "sent");
  if ((isSent || isTheirTurn) && !writesMore)
    return (
      <TheirTurn
        c={c}
        sent={isSent ? (hasArrived ? arrived : text) : null}
        onWriteMore={() => setWritesMore(true)}
      />
    );

  return (
    <>
      <div className="flex flex-col gap-1.5">
        <h2
          id={`state-${c.matchId}`}
          className={cn(
            "text-muted-foreground flex items-center gap-1.5 px-1 text-sm font-medium empty:hidden",
            // The peach box and Send show it.
            state === "draft" && "sr-only",
          )}
        >
          {hasWords ? (
            <BoxLabel state={state} isInvite={kind === "date"} />
          ) : null}
        </h2>
        <InputGroup
          className={cn(
            "rounded-3xl",
            state === "draft"
              ? "border-draft-edge bg-draft text-draft-foreground dark:bg-draft"
              : // The clear edge is for forced colors, as on a card.
                "bg-card shadow-soft dark:bg-card border-transparent",
          )}
        >
          <InputGroupTextarea
            ref={box}
            dir="auto"
            value={text}
            onChange={(e) => {
              // Typing while the first draft is on its way: they write it.
              if (busy && !c.draft) stop();
              // Clearing words left here must not take the box away.
              if (last?.role === "me") setWritesMore(true);
              setText(e.target.value);
            }}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                (e.ctrlKey || e.metaKey) &&
                canSend &&
                !paused
              ) {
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
              "max-h-60 px-5 text-base leading-snug md:text-base",
              isTight
                ? "min-h-11 py-2"
                : "min-h-16 pt-4 pb-1 [@media(max-height:619px)]:min-h-14 [@media(max-height:619px)]:pt-2",
              state === "draft" && "font-semibold",
              busy && "opacity-50",
              swaps > 0 && (swaps % 2 ? "yovlo-swap-a" : "yovlo-swap-b"),
            )}
          />
          <InputGroupAddon
            align="block-end"
            className={cn(
              "flex-wrap gap-x-1 gap-y-0 px-3 pt-0 pb-1.5",
              state === "draft" && "text-draft-foreground",
            )}
          >
            {reason ? (
              <p className="flex w-full items-start gap-2 px-2 pt-1 text-start text-sm leading-snug font-normal">
                <Icons.Lightbulb
                  aria-hidden
                  className="mt-0.5 !size-4 shrink-0"
                />
                <span className="sr-only">{t("chat.why")} </span>
                <span dir="auto" className="min-w-0 wrap-anywhere">
                  {reason}
                </span>
              </p>
            ) : null}
            {busy ? (
              <Button variant="ghost" className={LINK} onClick={stop}>
                {t("chat.stop")}
              </Button>
            ) : null}
            {ownWords || (other && !busy) ? (
              <Button variant="ghost" className={LINK} onClick={undo}>
                <Icons.RotateCcw /> {t("chat.undoChoice")}
              </Button>
            ) : null}
            {c.draft && !busy && versions.length > 1 ? (
              <Versions
                versions={versions}
                at={shown ?? versions.length - 1}
                onShow={show}
              />
            ) : null}
            {hasWords && !busy ? (
              <Button
                variant="ghost"
                className={LINK}
                onClick={() => void draft()}
              >
                {c.draft ? <Icons.RefreshCw /> : <Icons.Sparkles />}
                {c.draft ? t("chat.redo") : writeLabel}
              </Button>
            ) : null}
            <Adjust
              c={c}
              flavor={flavor}
              disabled={busy}
              onFlavor={(mood) => {
                setFlavor(mood);
                // With no draft yet, picking a mood only sets it for the first one.
                if (c.draft) void draft({ mood, way: kind });
              }}
              onAccent={(accent) => {
                void storage.updateConversation(c.matchId, (x) => ({
                  ...x,
                  accent,
                }));
                if (c.draft) void draft({ chat: { ...c, accent }, way: kind });
              }}
            />
            <FreeDraftsLeft className="ms-auto px-2 text-inherit" />
          </InputGroupAddon>
        </InputGroup>
      </div>
      <SendState
        c={c}
        status={status}
        outbox={outbox}
        isShown={status === state}
      />
      <DraftProblem
        failed={failed}
        hasNotice={isStuck}
        onReady={() => setFailed(null)}
      />
      {isStuck ? (
        <Card>
          <AiNotice
            isAnswer={needsAi}
            onReady={() => setFailed(null)}
            tryWriting={{ label: writeLabel, onWrite: () => void draft() }}
          />
        </Card>
      ) : null}
      {why && isAutomatic ? (
        <p className="text-xs">{t(`chat.${why}Waits`)}</p>
      ) : null}
      <p
        id={`send-note-${c.matchId}`}
        // About Send, so only beside it.
        hidden={!hasWords}
        className="text-muted-foreground text-xs"
      >
        {/* Autopilot left this one to the user: say why. */}
        {!justSent && state === "draft" && waits ? (
          <span className="text-foreground block">{t(`chat.${waits}`)}</span>
        ) : null}
        {justSent ? (
          t("chat.justSent", { name: c.name })
        ) : (
          <span className="sr-only">{t("chat.sendNote")}</span>
        )}
      </p>
      {paused ? <PausedLine hasResume={!hasWords} /> : null}
      {canAsk || !isStuck ? (
        <Foot>
          {canAsk ? (
            <Ask c={c} canPlan={canPlan} onAsk={(way) => void draft({ way })} />
          ) : null}
          {/* One main button: with nothing to send yet, it is the draft. */}
          {hasWords ? (
            paused ? (
              <Button
                className={MAIN}
                onClick={() => void setPaused(false, "chats")}
              >
                <Icons.Play /> {t("chat.resumeSend")}
              </Button>
            ) : (
              <Button
                className={MAIN}
                disabled={!canSend}
                onClick={() => void send()}
              >
                <Icons.SendHorizontal className="rtl:rotate-180" />
                {kind === "date" ? t("chat.sendInvite") : t("chat.send")}
              </Button>
            )
          ) : isStuck ? null : (
            <Button
              className={MAIN}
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
        </Foot>
      ) : null}
    </>
  );
};

/** ‹ 2/3 ›: every version written for this moment. */
const Versions = ({
  versions,
  at,
  onShow,
}: {
  versions: string[];
  at: number;
  onShow: (version: string) => void;
}) => {
  const { t } = useT();
  const step = (to: number, label: string, icon: ReactNode) => (
    <Button
      variant="ghost"
      className={cn(LINK, "w-9 px-0")}
      aria-label={label}
      disabled={versions[to] === undefined}
      onClick={() => onShow(versions[to]!)}
    >
      {icon}
    </Button>
  );
  return (
    <span className="-ms-2 flex items-center">
      {step(
        at - 1,
        t("chat.versionBefore"),
        <Icons.ChevronLeft className="rtl:rotate-180" />,
      )}
      <span
        role="status"
        aria-label={t("chat.version", { n: at + 1, total: versions.length })}
        className="text-sm tabular-nums"
      >
        {at + 1}/{versions.length}
      </span>
      {step(
        at + 1,
        t("chat.versionAfter"),
        <Icons.ChevronRight className="rtl:rotate-180" />,
      )}
    </span>
  );
};

/** A quiet button in the box, on card or on peach. */
const LINK =
  "h-11 rounded-full px-2 text-sm text-inherit hover:bg-current/10 hover:text-inherit aria-expanded:bg-current/10 aria-expanded:text-inherit dark:hover:bg-current/10";
/** How this reply should sound: a tap writes it again. */
const Adjust = ({
  c,
  flavor,
  disabled,
  onFlavor,
  onAccent,
}: {
  c: Conversation;
  flavor: Flavor;
  disabled: boolean;
  onFlavor: (flavor: Flavor) => void;
  /** Undefined: the user's usual one. */
  onAccent: (accent: string | undefined) => void;
}) => {
  const { t } = useT();
  const accents = chatAccents(c, useSettings());
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={disabled}
        render={<Button variant="ghost" className={LINK} />}
      >
        <Icons.SlidersHorizontal /> {t("chat.adjust")}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        side="top"
        className="w-56 rounded-2xl p-1.5"
      >
        <Choices
          title={t("style.flavor")}
          value={flavor}
          items={FLAVORS.map((value) => ({
            value,
            label: t(`style.${value}`),
          }))}
          onPick={onFlavor}
        />
        {accents ? (
          <>
            <DropdownMenuSeparator />
            <Choices
              title={t("style.accentOf", { language: accents.language })}
              value={accents.current}
              items={accents.items}
              onPick={(tag) => onAccent(tag === accents.own ? undefined : tag)}
            />
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

/** One of a few, under its name. */
const Choices = <T extends string>({
  title,
  value,
  items,
  onPick,
}: {
  title: string;
  value: T;
  items: { value: T; label: string }[];
  onPick: (value: T) => void;
}) => (
  <DropdownMenuGroup>
    <DropdownMenuLabel className="px-3">{title}</DropdownMenuLabel>
    <DropdownMenuRadioGroup value={value}>
      {items.map((item) => (
        <DropdownMenuRadioItem
          key={item.value}
          value={item.value}
          closeOnClick
          className={ITEM}
          onClick={() => {
            if (item.value !== value) onPick(item.value);
          }}
        >
          {item.label}
        </DropdownMenuRadioItem>
      ))}
    </DropdownMenuRadioGroup>
  </DropdownMenuGroup>
);

/** Nothing to do here until they answer: who is next, or done. */
const TheirTurn = ({
  c,
  sent,
  onWriteMore,
}: {
  c: Conversation;
  /** What just went out from here. */
  sent: string | null;
  onWriteMore: () => void;
}) => {
  const { t } = useT();
  const nav = useNav();
  const { next } = useInbox();
  const { writesOnOpen } = useAiNeed(next?.conversation);
  const { paused } = useAutomation();
  const hasProfile = useProfile() !== null;
  const { log } = useSendStates();
  const move = next?.conversation.matchId === c.matchId ? null : next;
  const isFirst = log.activity.filter((a) => a.via === "panel").length === 1;

  return (
    <div
      ref={sent === null ? null : keepFocus}
      tabIndex={-1}
      className="flex flex-col gap-3 outline-none"
    >
      {/* Until Tinder's own copy shows up in the chat above. */}
      {sent === null ||
      isSameText(c.messages.at(-1)?.content ?? "", sent) ? null : (
        <p
          dir="auto"
          className={cn(
            BUBBLE,
            "bg-sent text-sent-foreground self-end rounded-ee-md",
          )}
        >
          {sent}
        </p>
      )}
      {sent === null ? (
        <p className="text-muted-foreground self-end px-1 text-sm wrap-anywhere">
          {t("chat.waitingFor", { name: c.name })}
        </p>
      ) : (
        <h2
          role="status"
          className="text-success flex items-center gap-1.5 self-end text-sm font-semibold wrap-anywhere"
        >
          <Icons.Check aria-hidden className="yovlo-pop size-4 shrink-0" />
          <span>{t("chat.sentTo", { name: c.name })}</span>
        </h2>
      )}
      {sent !== null && !move && isFirst && !hasProfile ? (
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
      {paused ? <PausedLine hasResume /> : null}
      <Foot>
        <Button
          variant="secondary"
          className="h-auto min-h-13 shrink-0 rounded-full px-5"
          onClick={onWriteMore}
        >
          {t("chat.writeMore")}
        </Button>
        <Button
          className={MAIN}
          onClick={() =>
            move ? nav.open(moveDetail(move, writesOnOpen)) : nav.home()
          }
        >
          {move
            ? t("chat.next", { name: move.conversation.name })
            : t("chat.done")}
        </Button>
      </Foot>
    </div>
  );
};

/** What YOVLO knows about this match (AI summary, made on demand). */
const Memory = ({ c }: { c: Conversation }) => {
  const { t } = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<DraftErrorKey | "unreadable" | null>(null);
  const { freeDrafts } = useAiNeed();
  const known = knownOf(c);
  const insight = c.insight && { ...c.insight, ...known };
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
        await storage.updateConversation(c.matchId, (x) =>
          withNotes(x, result.insight, c),
        );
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
        {insight.summary ? (
          <p dir="auto" className="text-sm leading-relaxed break-words">
            {insight.summary}
          </p>
        ) : null}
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
/** Asked for outside the box: a draft, or another because this is not like them. */
type Wanted = "auto" | "dislike";

const WAY_ICON = {
  number: Icons.Phone,
  snapchat: Icons.Ghost,
  instagram: Icons.Camera,
} as const;
