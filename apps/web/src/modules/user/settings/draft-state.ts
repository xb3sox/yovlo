"use client";

import { createContext, useContext, useLayoutEffect } from "react";

export type DraftField = "name" | "email" | "password";
export type DraftState = "clean" | "dirty" | "saving";
export type OnDraftChange = (field: DraftField, state: DraftState) => void;

/** The page around the forms: it asks before unsaved text is lost. */
export const SettingsDraftContext = createContext<{
  onChange?: OnDraftChange;
  /** Something is typed and not saved, or being saved. */
  isHeld: boolean;
}>({ isHeld: false });

/** Tells the page about this form. Hands back the same call, for each key press. */
export function useSettingsDraft(
  field: DraftField,
  dirty: boolean,
  saving: boolean,
) {
  const { onChange } = useContext(SettingsDraftContext);
  useLayoutEffect(() => {
    onChange?.(field, saving ? "saving" : dirty ? "dirty" : "clean");
    return () => onChange?.(field, "clean");
  }, [field, dirty, saving, onChange]);
  return onChange;
}
