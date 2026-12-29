import { useMemo, useSyncExternalStore } from "react";

import { Icons } from "@workspace/ui-web/icons";
import { Input } from "@workspace/ui-web/input";

import { ROWS, ScreenHeader } from "~/modules/yovlo/components/panel/kit";
import { withTriage } from "~/modules/yovlo/lib/analyze";
import { chatListStore, matchesQuery } from "~/modules/yovlo/lib/chat-list";
import { useSiteConversations, useT } from "~/modules/yovlo/lib/hooks";

import { ChatRow, Rows } from "./chats";

/** Find one person by name, matches included. */
export const Search = () => {
  const { t } = useT();
  const raw = useSiteConversations();
  const { query } = useSyncExternalStore(
    chatListStore.subscribe,
    chatListStore.get,
  );
  const found = useMemo(
    () =>
      raw
        .filter((c) => matchesQuery(c.name, query))
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .map((c) => withTriage(c)),
    [raw, query],
  );
  const trimmed = query.trim();

  return (
    <div className="flex flex-col gap-3">
      <ScreenHeader title={t("chats.search")} />
      <div className="relative">
        <Icons.Search
          aria-hidden
          className="text-muted-foreground pointer-events-none absolute start-4 top-1/2 size-4 -translate-y-1/2"
        />
        <Input
          // The tap on the search button asked for this field.
          autoFocus
          type="search"
          value={query}
          onChange={(e) => chatListStore.set({ query: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === "Escape" && query) {
              e.preventDefault();
              chatListStore.set({ query: "" });
            }
            // Down goes into the list (not while an IME is composing).
            if (e.key === "ArrowDown" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              document.querySelector<HTMLElement>("[data-match]")?.focus();
            }
          }}
          aria-label={t("chats.search")}
          placeholder={t("chats.searchPlaceholder")}
          autoComplete="off"
          enterKeyHint="search"
          className="bg-card shadow-soft h-13 rounded-full ps-11 pe-12 [&::-webkit-search-cancel-button]:hidden"
        />
        {query ? (
          <button
            type="button"
            onClick={(e) => {
              chatListStore.set({ query: "" });
              e.currentTarget.parentElement?.querySelector("input")?.focus();
            }}
            aria-label={t("chats.clearSearch")}
            className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 absolute end-1 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full outline-none focus-visible:ring-[3px]"
          >
            <Icons.X aria-hidden className="size-4" />
          </button>
        ) : null}
      </div>
      <p role="status" className="sr-only">
        {trimmed ? t("chats.results", { count: found.length }) : ""}
      </p>
      {found.length ? (
        <Rows>
          <ul aria-label={t("tab.chats")} className={ROWS}>
            {found.map((c) => (
              <li key={c.matchId}>
                <ChatRow c={c} />
              </li>
            ))}
          </ul>
        </Rows>
      ) : (
        <p className="text-muted-foreground py-6 text-center text-sm wrap-anywhere">
          {trimmed ? t("chats.noMatch", { query: trimmed }) : t("chats.empty")}
        </p>
      )}
    </div>
  );
};
