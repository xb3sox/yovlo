import { cn } from "@workspace/ui";
import { Button } from "@workspace/ui-web/button";
import { Icons } from "@workspace/ui-web/icons";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui-web/select";

import {
  ACCENTS,
  arabicIn,
  countryName,
  countryOf,
  dialectOf,
  isOldAccent,
  languageName,
  languageOf,
  suggestAccent,
  withAccent,
  writtenDialect,
} from "~/modules/yovlo/lib/accents";
import { useConversations, useSettings, useT } from "~/modules/yovlo/lib/hooks";
import { detectDialect } from "~/modules/yovlo/lib/language";
import { storage } from "~/modules/yovlo/lib/storage";

import { HIT } from "./kit";

import type { Conversation } from "~/modules/yovlo/lib/storage";

/**
 * A new Arabic accent: drafts waiting in the old one go, before Autopilot
 * could send one. An invitation or a number ask stays: the user chose it.
 */
const save = async (accents: string[], before: string[]) => {
  await storage.setSettings({ accents });
  if (arabicIn(accents) === arabicIn(before)) return;
  await storage.updateConversations((list) =>
    list.map((c) =>
      c.draft &&
      !c.draft.kind &&
      !c.accent &&
      isOldAccent(c.draft.text, accents)
        ? { ...c, draft: undefined }
        : c,
    ),
  );
};

const byName = (codes: string[], nameOf: (code: string) => string) =>
  codes
    .map((value) => ({ value, label: nameOf(value) }))
    .sort((a, b) => a.label.localeCompare(b.label));

/** The languages the user writes, each in the accent they pick. */
export const Languages = () => {
  const { t } = useT();
  const { accents, locale } = useSettings();
  const conversations = useConversations();
  const left = byName(
    Object.keys(ACCENTS).filter(
      (code) => !accents.some((tag) => languageOf(tag) === code),
    ),
    (code) => languageName(code, locale),
  );
  return (
    <div className="flex flex-col gap-3">
      {accents.length ? (
        <ul className="flex flex-col gap-2">
          {accents.map((tag) => (
            <Accent key={languageOf(tag)} tag={tag} accents={accents} />
          ))}
        </ul>
      ) : (
        <Suggestions conversations={conversations} />
      )}
      <Select
        value={null}
        items={left}
        onValueChange={(code: string | null) =>
          code &&
          void save(
            withAccent(accents, suggestAccent(code, conversations)),
            accents,
          )
        }
      >
        <SelectTrigger
          className="h-11 w-full"
          aria-label={t("style.addLanguage")}
        >
          <SelectValue placeholder={t("style.addLanguage")} />
        </SelectTrigger>
        <SelectContent>
          {left.map(({ value, label }) => (
            <SelectItem key={value} value={value}>
              {label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
};

/** One language: its accent, where there is a choice, and a way out. */
const Accent = ({ tag, accents }: { tag: string; accents: string[] }) => {
  const { t } = useT();
  const { locale } = useSettings();
  const code = languageOf(tag);
  const language = languageName(tag, locale);
  return (
    <li className="bg-card flex min-h-13 items-center gap-2 rounded-2xl border py-1 ps-4 pe-1">
      <span className="min-w-0 flex-1 truncate text-sm font-medium">
        {language}
      </span>
      {ACCENTS[code]?.length ? (
        <Countries
          tag={tag}
          label={t("style.accentOf", { language })}
          onChange={(next) => void save(withAccent(accents, next), accents)}
          className="h-11 border-0 bg-transparent shadow-none dark:bg-transparent"
        />
      ) : null}
      <Button
        size="icon"
        variant="ghost"
        className="size-11"
        aria-label={t("common.remove", { item: language })}
        onClick={() =>
          void save(
            accents.filter((other) => other !== tag),
            accents,
          )
        }
      >
        <Icons.X />
      </Button>
    </li>
  );
};

const Countries = ({
  tag,
  label,
  onChange,
  disabled,
  className,
}: {
  tag: string;
  label: string;
  onChange: (tag: string) => void;
  disabled?: boolean;
  className?: string;
}) => {
  const { locale } = useSettings();
  const code = languageOf(tag);
  const items = (ACCENTS[code] ?? []).map((country) => ({
    value: `${code}-${country}`,
    label: countryName(country, locale),
  }));
  const current = countryName(countryOf(tag) ?? "", locale);
  return (
    <Select
      value={tag}
      items={items}
      onValueChange={(next: string | null) => next && onChange(next)}
    >
      <SelectTrigger
        className={cn("w-auto max-w-44", className)}
        aria-label={`${label}: ${current}`}
        disabled={disabled}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map(({ value, label: name }) => (
          <SelectItem key={value} value={value}>
            {name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
};

/** One tap instead of two menus: what the user seems to write already. */
const Suggestions = ({ conversations }: { conversations: Conversation[] }) => {
  const { locale } = useSettings();
  const codes = [
    ...(writtenDialect(conversations) ? ["ar"] : []),
    ...navigator.languages.map(languageOf),
  ].filter((code) => Object.hasOwn(ACCENTS, code));
  return (
    <div className="flex flex-wrap gap-x-1.5 gap-y-3.5">
      {[...new Set(codes)].slice(0, 2).map((code) => {
        const tag = suggestAccent(code, conversations);
        const country = countryOf(tag);
        return (
          <button
            key={code}
            type="button"
            className={cn(
              HIT,
              "bg-card hover:border-primary flex min-h-8 items-center rounded-full border px-3 text-xs font-medium",
            )}
            onClick={() => void save([tag], [])}
          >
            + {languageName(tag, locale)}
            {country ? ` (${countryName(country, locale)})` : ""}
          </button>
        );
      })}
    </div>
  );
};

/**
 * This chat's accent. Only where there is something to choose: the match
 * writes another Arabic dialect than the user, or the user already picked.
 */
export const ChatAccent = ({
  c,
  onPick,
  disabled,
  className,
}: {
  c: Conversation;
  onPick: (accent: string | undefined) => void;
  disabled?: boolean;
  className?: string;
}) => {
  const { t } = useT();
  const { accents, locale } = useSettings();
  const own = arabicIn(accents);
  if (!own) return null;
  const theirs = detectDialect(
    c.messages
      .filter((m) => m.role === "them")
      .slice(-10)
      .map((m) => m.content)
      .join("\n"),
  );
  if (!c.accent && (theirs === "msa" || theirs === dialectOf(own))) return null;
  return (
    <Countries
      tag={c.accent ?? own}
      label={t("style.accentOf", { language: languageName("ar", locale) })}
      onChange={(tag) => onPick(tag === own ? undefined : tag)}
      disabled={disabled}
      className={className}
    />
  );
};
