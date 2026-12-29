"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useTranslation } from "@workspace/i18n";
import { Button } from "@workspace/ui-web/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogTitle,
} from "@workspace/ui-web/dialog";

import { SettingsDraftContext } from "~/modules/user/settings/draft-state";

import type {
  DraftField,
  DraftState,
  OnDraftChange,
} from "~/modules/user/settings/draft-state";

const CLEAN: Record<DraftField, DraftState> = {
  name: "clean",
  email: "clean",
  password: "clean",
};

const isHeldBy = (drafts: Record<DraftField, DraftState>) =>
  Object.values(drafts).some((state) => state !== "clean");

/** Where a click leads in this tab; null: nowhere else. */
const destinationOf = (event: React.MouseEvent): URL | null => {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey ||
    !(event.target instanceof Element)
  )
    return null;
  const link = event.target.closest<HTMLAnchorElement>("a[href]");
  if (
    !link ||
    (link.target && link.target !== "_self") ||
    link.hasAttribute("download")
  )
    return null;
  const destination = new URL(link.href, window.location.href);
  return ["http:", "https:"].includes(destination.protocol)
    ? destination
    : null;
};

/** Asks before a link or the Back button leaves text that is typed and not saved. */
export const DraftGuard = ({ children }: { children: React.ReactNode }) => {
  const { t } = useTranslation("dashboard");
  const router = useRouter();
  const [drafts, setDrafts] = useState(CLEAN);
  // Read by the click itself: a key press just before it has not rendered yet.
  const latest = useRef(drafts);
  const [destination, setDestination] = useState<URL | null>(null);
  const keepEditing = useRef<HTMLButtonElement>(null);

  const states = Object.values(drafts);
  const isSaving = states.includes("saving");
  const isHeld = isHeldBy(drafts);
  // Saved in the meantime: the next draft starts without an old question.
  if (!isHeld && destination) setDestination(null);
  const onChange = useCallback<OnDraftChange>((field, state) => {
    latest.current = { ...latest.current, [field]: state };
    setDrafts((previous) =>
      previous[field] === state ? previous : { ...previous, [field]: state },
    );
  }, []);
  const value = useMemo(() => ({ onChange, isHeld }), [onChange, isHeld]);

  // The browser's own question, for a refresh or a closed tab.
  useEffect(() => {
    if (!isHeld) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    // Back and Forward stay in the page, so no beforeunload. A browser that
    // can't stop them moves on without asking.
    const history = "navigation" in window ? window.navigation : undefined;
    const onNavigate = (event: NavigateEvent) => {
      if (
        event.navigationType !== "traverse" ||
        !event.cancelable ||
        event.hashChange ||
        !isHeldBy(latest.current)
      )
        return;
      event.preventDefault();
      setDestination(new URL(event.destination.url));
    };
    history?.addEventListener("navigate", onNavigate);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      history?.removeEventListener("navigate", onNavigate);
    };
  }, [isHeld]);

  const discard = () => {
    if (!destination || Object.values(latest.current).includes("saving"))
      return;
    latest.current = CLEAN;
    setDrafts(CLEAN);
    setDestination(null);
    // After Back too: Safari can't go to a place in the history it was kept from.
    if (destination.origin === window.location.origin)
      router.push(destination.pathname + destination.search + destination.hash);
    else window.location.assign(destination.href);
  };

  return (
    <SettingsDraftContext value={value}>
      <div
        className="contents"
        // Before Next.js or the browser follows the link.
        onClickCapture={(event) => {
          if (!isHeldBy(latest.current)) return;
          const url = destinationOf(event);
          if (!url) return;
          const { origin, pathname, search } = window.location;
          const isSamePage =
            url.origin === origin &&
            url.pathname === pathname &&
            url.search === search;
          if (isSamePage && url.hash) return;
          event.preventDefault();
          event.stopPropagation();
          // Already here: nothing to leave, and nothing to lose.
          if (!isSamePage) setDestination(url);
        }}
      >
        {children}
      </div>
      <Dialog
        open={destination !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) setDestination(null);
        }}
      >
        <DialogContent
          className="sm:max-w-sm"
          initialFocus={keepEditing}
          showCloseButton={false}
        >
          <DialogTitle role="alert">
            {t(
              isSaving
                ? "user.yovlo.settingsSections.saving"
                : "user.yovlo.settingsSections.unsaved",
            )}
          </DialogTitle>
          <DialogFooter>
            <Button
              ref={keepEditing}
              variant="outline"
              onClick={() => setDestination(null)}
            >
              {t("user.yovlo.settingsSections.keepEditing")}
            </Button>
            <Button variant="destructive" disabled={isSaving} onClick={discard}>
              {t("user.yovlo.settingsSections.discard")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </SettingsDraftContext>
  );
};
