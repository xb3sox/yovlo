import { useEffect, useRef, useState } from "react";

import { cn } from "@workspace/ui";
import { Button } from "@workspace/ui-web/button";
import { Icons } from "@workspace/ui-web/icons";
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from "@workspace/ui-web/popover";

import { generateInsight } from "~/modules/yovlo/lib/ai";
import { useAiNeed } from "~/modules/yovlo/lib/ai-need";
import {
  factsOf,
  forgetFact,
  undoForget,
  withNotes,
} from "~/modules/yovlo/lib/facts";
import { useAutomation, useSettings, useT } from "~/modules/yovlo/lib/hooks";
import { isAllOff, storage } from "~/modules/yovlo/lib/storage";

import { HIT } from "./kit";

import type { ShownFact } from "~/modules/yovlo/lib/facts";
import type { Conversation, Fact } from "~/modules/yovlo/lib/storage";

/** What YOVLO knows about them, each with the message that says so. */
export const Remembers = ({ c }: { c: Conversation }) => {
  const { t } = useT();
  const [removed, setRemoved] = useState<Fact>();
  const [isUndone, setIsUndone] = useState(false);
  const { actions } = useSettings();
  const { paused } = useAutomation();
  const { need } = useAiNeed(c);
  const isWorking = !paused && !isAllOff(actions) && need === null;
  const undo = useRef<HTMLButtonElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  useProof(c);
  const facts = factsOf(c);
  if (!facts.length && !removed) return null;

  return (
    <section
      aria-labelledby={`remembers-${c.matchId}`}
      className="flex flex-col gap-3"
    >
      <h2
        ref={title}
        id={`remembers-${c.matchId}`}
        tabIndex={-1}
        // A short panel needs the room for the reply.
        className="text-muted-foreground px-1 text-sm font-medium outline-none [@media(max-height:619px)]:sr-only"
      >
        {t("chat.remembers")}
      </h2>
      {facts.length ? (
        <ul className="flex flex-wrap gap-x-2 gap-y-3.5">
          {facts.map((fact) => (
            <li key={fact.text} className="flex max-w-full">
              <FactChip
                fact={fact}
                name={c.name}
                // The chip is gone: the keyboard goes on from Undo.
                goTo={() => undo.current}
                onRemove={() => {
                  const at = Date.now();
                  setRemoved({ text: fact.text, quote: fact.quote });
                  setIsUndone(false);
                  void storage.updateConversation(c.matchId, (x) =>
                    forgetFact(x, fact, at, isWorking),
                  );
                }}
              />
            </li>
          ))}
        </ul>
      ) : null}
      {removed && !isUndone ? (
        <p
          role="status"
          className="text-muted-foreground flex flex-wrap items-center gap-x-1 px-1 text-sm"
        >
          {t("chat.factRemoved")}
          <Button
            ref={undo}
            variant="ghost"
            className="text-foreground h-11 rounded-full px-3 text-sm"
            onClick={() => {
              // This button goes away: the keyboard goes on from the list.
              title.current?.focus();
              setIsUndone(true);
              void storage.updateConversation(c.matchId, (x) =>
                undoForget(x, removed),
              );
            }}
          >
            <Icons.RotateCcw /> {t("chat.undoChoice")}
          </Button>
        </p>
      ) : null}
    </section>
  );
};

const FactChip = ({
  fact,
  name,
  goTo,
  onRemove,
}: {
  fact: ShownFact;
  name: string;
  goTo: () => HTMLElement | null;
  onRemove: () => void;
}) => {
  const { t } = useT();
  const isRemoved = useRef(false);
  return (
    <Popover>
      <PopoverTrigger
        className={cn(
          HIT,
          "bg-card hover:border-primary flex min-h-8 max-w-full min-w-0 items-center rounded-full border px-3 py-1 text-start text-sm font-medium",
        )}
      >
        {/* The notes' own language may not be the panel's. */}
        <span dir="auto" className="min-w-0 wrap-anywhere">
          {fact.text}
        </span>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        finalFocus={() => (isRemoved.current && goTo()) || true}
        className="w-72 max-w-[calc(100vw-2rem)] gap-2 rounded-2xl p-4"
      >
        <PopoverTitle className="text-muted-foreground text-sm font-medium wrap-anywhere">
          {t("chat.theySaid", { name })}
        </PopoverTitle>
        <blockquote
          dir="auto"
          className="line-clamp-6 text-base leading-normal wrap-anywhere whitespace-pre-line"
        >
          {fact.message.content}
        </blockquote>
        <Button
          variant="outline"
          className="mt-1 h-11 self-start rounded-full px-4"
          onClick={() => {
            isRemoved.current = true;
            onRemove();
          }}
        >
          <Icons.X /> {t("chat.removeFact")}
        </Button>
      </PopoverContent>
    </Popover>
  );
};

/** Chats asked about since the panel opened: a failed one waits for the next. */
const asked = new Set<string>();

/**
 * Notes written before facts had their proof are written once more, only for
 * a chat the user opens and only where YOVLO writes notes by itself anyway.
 */
const useProof = (c: Conversation) => {
  const { actions } = useSettings();
  const { paused } = useAutomation();
  const { need, freeDrafts } = useAiNeed(c);
  const isWanted =
    c.insight !== undefined &&
    !c.insight.facts &&
    !c.flags?.length &&
    !paused &&
    !isAllOff(actions) &&
    need === null &&
    // Free drafts are for replies.
    freeDrafts === null;
  useEffect(() => {
    if (!isWanted || asked.has(c.matchId)) return;
    asked.add(c.matchId);
    void generateInsight(c, true).then((result) =>
      "insight" in result
        ? storage.updateConversation(c.matchId, (x) =>
            withNotes(x, result.insight, c),
          )
        : undefined,
    );
  }, [c, isWanted]);
};
