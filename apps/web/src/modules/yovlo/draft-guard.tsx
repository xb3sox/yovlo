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

/** Asks before a link leaves text that is typed and not saved. */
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
  const isHeld = isSaving || states.includes("dirty");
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
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isHeld]);

  const discard = () => {
    if (!destination || Object.values(latest.current).includes("saving"))
      return;
    latest.current = CLEAN;
    setDrafts(CLEAN);
    setDestination(null);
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
          if (Object.values(latest.current).every((state) => state === "clean"))
            return;
          const leadsTo = destinationOf(event);
          if (!leadsTo) return;
          event.preventDefault();
          event.stopPropagation();
          setDestination(leadsTo);
        }}
      >
        {children}
      </div>
      {/* Saved in the meantime: nothing left to ask. */}
      <Dialog
        open={destination !== null && isHeld}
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
