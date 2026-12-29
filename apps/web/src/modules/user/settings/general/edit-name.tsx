"use client";

import { standardSchemaResolver } from "@hookform/resolvers/standard-schema";
import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { memo } from "react";
import { Controller, useForm } from "react-hook-form";

import { updateUserSchema } from "@workspace/auth";
import { useTranslation } from "@workspace/i18n";
import { Field, FieldError } from "@workspace/ui-web/field";
import { Input } from "@workspace/ui-web/input";
import { Spinner } from "@workspace/ui-web/spinner";
import { toast } from "@workspace/ui-web/toast";

import { SubmitButton } from "~/modules/common/submit-button";
import { useEarlyInput } from "~/modules/common/use-early-input";
import { onPromise } from "~/utils";

import { user } from "../../lib/api";
import { useSettingsDraft } from "../draft-state";
import { SettingsRow } from "../rows";

import type { User } from "@workspace/auth";

interface EditNameProps {
  readonly user: User;
}

export const EditName = memo<EditNameProps>((props) => {
  const { t } = useTranslation(["common", "auth"]);
  const router = useRouter();
  const form = useForm({
    resolver: standardSchemaResolver(updateUserSchema.pick({ name: true })),
    defaultValues: {
      name: props.user.name,
    },
  });
  const { ref, isReady } = useEarlyInput(form);

  const updateUser = useMutation({
    ...user.mutations.update,
    onSuccess: (_, data) => {
      form.reset({ name: data?.name ?? props.user.name });
      toast.add({ title: t("account.name.edit.success"), type: "success" });
      router.refresh();
    },
  });

  const onDraftChange = useSettingsDraft(
    "name",
    form.formState.isDirty,
    form.formState.isSubmitting || updateUser.isPending,
  );

  return (
    <SettingsRow
      label={t("name")}
      htmlFor="user-edit-name"
      className="max-sm:flex-col max-sm:items-start max-sm:gap-2"
    >
      <form
        ref={ref}
        method="post"
        className="flex min-w-0 flex-1 items-start justify-end gap-2 max-sm:w-full"
        id="user-edit-name-form"
        onSubmit={onPromise(
          form.handleSubmit((data) => updateUser.mutateAsync(data)),
        )}
      >
        <Controller
          name="name"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid} className="sm:max-w-xs">
              <Input
                {...field}
                onChange={(event) => {
                  field.onChange(event);
                  onDraftChange?.(
                    "name",
                    event.currentTarget.value === props.user.name
                      ? "clean"
                      : "dirty",
                  );
                }}
                id="user-edit-name"
                autoComplete="name"
                spellCheck={false}
                required
                minLength={2}
                maxLength={32}
                type="text"
                disabled={form.formState.isSubmitting}
                className="w-full"
                aria-invalid={fieldState.invalid}
              />
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />
        <SubmitButton
          form="user-edit-name-form"
          size="sm"
          isReady={isReady}
          // Nothing to save: out of sight, and Enter still sends nothing.
          className={form.formState.isDirty ? "h-11" : "hidden"}
          disabled={form.formState.isSubmitting || !form.formState.isDirty}
        >
          {form.formState.isSubmitting ? (
            <Spinner className="size-4" />
          ) : (
            t("save")
          )}
        </SubmitButton>
      </form>
    </SettingsRow>
  );
});

EditName.displayName = "EditName";
