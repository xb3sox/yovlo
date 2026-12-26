import { useState } from "react";

/** What the user wants and how YOVLO writes: shared by first run and Settings. */
import { cn } from "@workspace/ui";
import { Badge } from "@workspace/ui-web/badge";
import { Icons } from "@workspace/ui-web/icons";
import { Input } from "@workspace/ui-web/input";
import { Textarea } from "@workspace/ui-web/textarea";

import { ASK_WAYS, askStats } from "~/modules/yovlo/lib/ask";
import {
  dealBreakerLabel,
  SUGGESTED_DEAL_BREAKERS,
} from "~/modules/yovlo/lib/deal-breakers";
import { useConversations, useSettings, useT } from "~/modules/yovlo/lib/hooks";
import { learnStyle } from "~/modules/yovlo/lib/learn";
import { FLAVORS, storage } from "~/modules/yovlo/lib/storage";

import { ChoiceCard, FilterChips, HIT, RadioGroup } from "./kit";

import type { Flavor, Settings } from "~/modules/yovlo/lib/storage";

const patch = (value: Partial<Settings>) => void storage.setSettings(value);

const INTENTS = ["serious", "casual", "open"] as const;
const INTENT_ICONS = {
  serious: Icons.Heart,
  casual: Icons.Flame,
  open: Icons.Sparkles,
} as const;

/** The goal: one tap, plus optional words. No counts, no deadlines. */
export const GoalPicker = () => {
  const { t } = useT();
  const { intent, goalNote } = useSettings();
  return (
    <div className="flex flex-col gap-3">
      <RadioGroup label={t("goal.title")} className="flex flex-col gap-2">
        {INTENTS.map((v) => {
          const Icon = INTENT_ICONS[v];
          return (
            <ChoiceCard
              key={v}
              on={intent === v}
              icon={<Icon className="size-4" />}
              title={t(`intent.${v}`)}
              desc={t(`intent.${v}Desc`)}
              onPick={() => patch({ intent: v })}
            />
          );
        })}
      </RadioGroup>
      <label className="flex flex-col gap-1.5">
        <span className="text-muted-foreground text-xs">{t("goal.note")}</span>
        {/* Keyed by the saved value: a change elsewhere resets the field. */}
        <Input
          key={goalNote}
          defaultValue={goalNote}
          maxLength={200}
          placeholder={t("goal.notePlaceholder")}
          onBlur={(e) => {
            const next = e.target.value.trim();
            if (next !== goalNote) patch({ goalNote: next });
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
        />
      </label>
    </div>
  );
};

/** One-tap flavor chips; "Just you" means no extra mood. */
export const FlavorChips = ({
  value,
  onChange,
}: {
  value: Flavor;
  onChange: (flavor: Flavor) => void;
}) => {
  const { t } = useT();
  return (
    <FilterChips
      label={t("style.flavor")}
      value={value}
      onChange={onChange}
      options={FLAVORS.map((f) => ({
        value: f,
        text: t(`style.${f}`),
      }))}
    />
  );
};

/** Drafts always sound like the user; a flavor adds a mood on top. */
export const StylePicker = () => {
  const { t } = useT();
  const { tone } = useSettings();
  return (
    <div className="flex flex-col gap-2.5">
      <span className="text-muted-foreground flex items-center gap-1.5 text-xs">
        <Icons.Check className="text-success size-3.5 shrink-0" />
        {t("style.base")}
      </span>
      <FlavorChips value={tone} onChange={(tone) => patch({ tone })} />
    </div>
  );
};

/**
 * How the user likes to take a chat further (date, number, Snapchat,
 * Instagram), with how each went so far. Each chat still gets its own pick;
 * this is the starting point. Handles are optional, offered when asking.
 */
export const AskPicker = () => {
  const { t } = useT();
  const { askWay, handles } = useSettings();
  const conversations = useConversations();
  const stats = askStats(conversations);
  return (
    <div className="flex flex-col gap-3">
      <RadioGroup label={t("ask.title")} className="grid grid-cols-2 gap-2">
        {ASK_WAYS.map((way) => (
          <ChoiceCard
            key={way}
            on={askWay === way}
            title={t(`ask.${way}`)}
            desc={
              stats[way].asked
                ? t("ask.stat", {
                    yes: stats[way].yes,
                    asked: stats[way].asked,
                  })
                : undefined
            }
            onPick={() => patch({ askWay: way })}
          />
        ))}
      </RadioGroup>
      {(["snapchat", "instagram"] as const).map((app) => (
        <label key={app} className="flex flex-col gap-1.5">
          <span className="text-muted-foreground text-xs">
            {t(`ask.handle.${app}`)}
          </span>
          <Input
            key={handles[app]}
            defaultValue={handles[app]}
            maxLength={40}
            placeholder="@"
            dir="ltr"
            autoComplete="off"
            onBlur={(e) => {
              const next = e.target.value.trim();
              if (next === handles[app]) return;
              // Merge into the saved handles, never a stale render's copy.
              void storage
                .getSettings()
                .then((s) => patch({ handles: { ...s.handles, [app]: next } }));
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
            }}
          />
        </label>
      ))}
    </div>
  );
};

/** Deal-breakers as removable chips; type one word, Enter adds it. */
export const Boundaries = () => {
  const { boundaries: value } = useSettings();
  const { t } = useT();
  const [draft, setDraft] = useState("");
  const label = (b: string) => dealBreakerLabel(b, t);

  return (
    <div className="flex flex-col gap-2">
      {value.length ? (
        // mb: the remove buttons' 44 px hit areas stay clear of the row below.
        <div className="mb-1.5 flex flex-wrap gap-x-1.5 gap-y-3.5">
          {value.map((b) => (
            <Badge
              key={b}
              variant="secondary"
              className="gap-1 overflow-visible pe-1"
            >
              {label(b)}
              <button
                type="button"
                className={cn(
                  HIT,
                  "hover:text-destructive flex size-6 shrink-0 items-center justify-center rounded-full",
                )}
                aria-label={t("common.remove", { item: label(b) })}
                onClick={() =>
                  patch({ boundaries: value.filter((x) => x !== b) })
                }
              >
                <Icons.X className="size-3" />
              </button>
            </Badge>
          ))}
        </div>
      ) : null}
      <div className="flex flex-wrap gap-x-1.5 gap-y-3.5">
        {Object.keys(SUGGESTED_DEAL_BREAKERS)
          .filter((b) => !value.includes(b))
          .map((b) => (
            <button
              key={b}
              type="button"
              className={cn(
                HIT,
                "text-muted-foreground hover:text-foreground hover:border-primary flex min-h-8 items-center rounded-full border border-dashed px-2.5 text-xs",
              )}
              onClick={() => patch({ boundaries: [...value, b] })}
            >
              + {label(b)}
            </button>
          ))}
      </div>
      <form
        method="post"
        onSubmit={(e) => {
          e.preventDefault();
          const word = draft.trim();
          if (word && !value.includes(word))
            patch({ boundaries: [...value, word] });
          setDraft("");
        }}
      >
        <Input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={t("prefs.boundaryAdd")}
          aria-label={t("prefs.boundaries")}
          className="h-11"
        />
      </form>
    </div>
  );
};

/**
 * What YOVLO learned about how the user writes (from every synced chat),
 * plus their own notes, which win over the learned style.
 */
export const StyleNotes = () => {
  const { t } = useT();
  const { styleNotes } = useSettings();
  const style = learnStyle(useConversations());
  const traits = style
    ? [
        t("style.learned.words", { count: style.avgWords }),
        t(
          style.emojiShare > 0.3
            ? "style.learned.emojiOften"
            : style.emojiShare > 0.08
              ? "style.learned.emojiSome"
              : "style.learned.emojiRare",
        ),
        style.lowercaseShare > 0.6 ? t("style.learned.lowercase") : "",
        style.laugh ? t("style.learned.laugh", { laugh: style.laugh }) : "",
        style.questionShare > 0.4 ? t("style.learned.questions") : "",
        ...style.words.slice(0, 3).map((w) => `“${w}”`),
      ].filter(Boolean)
    : [];

  return (
    <div className="flex flex-col gap-3">
      <span className="text-muted-foreground text-xs">
        {style
          ? t("style.learned.from", { count: style.sample })
          : t("style.learned.none")}
      </span>
      {traits.length ? (
        <div className="flex flex-wrap gap-1.5">
          {traits.map((trait) => (
            <Badge key={trait} variant="secondary">
              {trait}
            </Badge>
          ))}
        </div>
      ) : null}
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">{t("style.notes")}</span>
        <span className="text-muted-foreground text-xs">
          {t("style.notesDesc")}
        </span>
        {/* Keyed by the saved value: a change elsewhere resets the field. */}
        <Textarea
          key={styleNotes}
          defaultValue={styleNotes}
          maxLength={500}
          rows={3}
          placeholder={t("style.notesPlaceholder")}
          onBlur={(e) => {
            const next = e.target.value.trim();
            if (next !== styleNotes) patch({ styleNotes: next });
          }}
        />
      </label>
    </div>
  );
};
